import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { reactive } from 'vue'
import type { Todo } from '~/types'
import { useTodoStore } from '~/stores/todos'
import { noteRateLimited, resetRateLimit } from '~/composables/useRateLimit'

const makeTodo = (uuid: string, overrides: Partial<Todo> = {}): Todo => ({
  uuid,
  folder: 'f-notes',
  title: uuid,
  body: '',
  color: 'default',
  completed: false,
  deleted: false,
  pinned: false,
  editing: false,
  is_archived: false,
  archived_by_folder: false,
  ...overrides,
})

const page = (todos: Todo[], next: string | null = null) => ({ data: todos, next })

/** fetchTodos stub that answers after `delayMs` and rejects with an AbortError when aborted. */
const delayed = (result: unknown, delayMs: number) => (_params?: string, _cursor?: string | null, signal?: AbortSignal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(result), delayMs)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(Object.assign(new Error('aborted'), { name: 'AbortError', aborted: true, statusCode: 0 }))
    })
  })
const setFolder = (uuid: string) => {
  folderStoreMock.activeFolder = { uuid, name: uuid, is_default: false }
}
const rateLimitError = () => Object.assign(new Error('too many requests. try again in 30s'), { statusCode: 429, code: 'rate_limited', retryAfter: 30 })

const mockApi = {
  fetchTodos: vi.fn(),
  updateTodo: vi.fn(),
  createTodo: vi.fn(),
  archiveNote: vi.fn(),
  bulkDelete: vi.fn(),
}
vi.stubGlobal('useTodoApi', () => mockApi)
vi.stubGlobal('useReminders', () => ({ schedule: vi.fn(), cancel: vi.fn(), syncAll: vi.fn(), syncFromServer: vi.fn() }))

// Reactive like the real Pinia store, so the todo store's computed filterParams follows folder changes.
const folderStoreMock = reactive({
  activeFolder: { uuid: 'f-notes', name: 'notes', is_default: true } as { uuid: string; name: string; is_default: boolean } | null,
  folders: [] as { uuid: string; name: string; is_default: boolean; note_count?: number }[],
  trashCount: 0,
  archiveCount: 0,
  revalidateSoon: vi.fn(),
})
vi.stubGlobal('useFolderStore', () => folderStoreMock)

describe('todo list loading', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    resetRateLimit()
    folderStoreMock.activeFolder = { uuid: 'f-notes', name: 'notes', is_default: true }
    folderStoreMock.folders = []
    folderStoreMock.trashCount = 0
    folderStoreMock.archiveCount = 0
  })

  afterEach(() => {
    resetRateLimit()
    vi.useRealTimers()
  })

  describe('errors and rate limits (FE-07)', () => {
    it('keeps the current list and sets loadError when a reload fails', async () => {
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('a'), makeTodo('b')]))
      const store = useTodoStore()
      await store.loadTodos()

      mockApi.fetchTodos.mockRejectedValueOnce(rateLimitError())
      await store.refreshTodos()

      expect(store.todos.map((t) => t.uuid)).toEqual(['a', 'b'])
      expect(store.loadError).toContain('too many requests')
      expect(store.loading).toBe(false)
    })

    it('does not reject when the first load fails, and retryLoad runs it again', async () => {
      mockApi.fetchTodos.mockRejectedValueOnce(Object.assign(new Error('server error'), { statusCode: 500 }))
      const store = useTodoStore()
      await expect(store.loadTodos()).resolves.toBeUndefined()
      expect(store.loadError).toBe('server error')

      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('a')]))
      await store.retryLoad()
      expect(store.loadError).toBeNull()
      expect(store.todos).toHaveLength(1)
    })

    it('pauses infinite scroll while rate limited', async () => {
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('a')], 'http://api.test/api/notes/?cursor=2'))
      const store = useTodoStore()
      await store.loadTodos()
      mockApi.fetchTodos.mockClear()

      noteRateLimited(30)
      await store.loadMore()
      expect(mockApi.fetchTodos).not.toHaveBeenCalled()

      resetRateLimit()
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('b')]))
      await store.loadMore()
      expect(store.todos.map((t) => t.uuid)).toEqual(['a', 'b'])
    })

    it('keeps loaded pages when loadMore fails', async () => {
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('a')], 'http://api.test/api/notes/?cursor=2'))
      const store = useTodoStore()
      await store.loadTodos()
      mockApi.fetchTodos.mockRejectedValueOnce(new Error('boom'))
      await expect(store.loadMore()).resolves.toBeUndefined()
      expect(store.todos.map((t) => t.uuid)).toEqual(['a'])
      expect(store.hasMore).toBe(true)
    })
  })

  describe('abort and sequence guard (FE-02)', () => {
    it('a slow response for an earlier folder never overwrites the latest folder', async () => {
      vi.useFakeTimers()
      const store = useTodoStore()
      const signals: AbortSignal[] = []
      mockApi.fetchTodos.mockImplementation((params: string, cursor: string | null, signal: AbortSignal) => {
        signals.push(signal)
        const folder = params.replace('folder=', '')
        // c1 answers slowest, c5 fastest
        const delay = { c1: 500, c2: 400, c3: 300, c4: 200, c5: 100 }[folder] ?? 100
        return delayed(page([makeTodo(`${folder}-note`, { folder })]), delay)(params, cursor, signal)
      })

      const loads: Promise<void>[] = []
      for (const f of ['c1', 'c2', 'c3', 'c4', 'c5']) {
        setFolder(f)
        loads.push(store.loadTodos())
        await vi.advanceTimersByTimeAsync(20)
      }
      await vi.advanceTimersByTimeAsync(600)
      await Promise.all(loads)

      expect(store.todos.map((t) => t.uuid)).toEqual(['c5-note'])
      expect(signals.slice(0, 4).every((s) => s.aborted)).toBe(true)
      expect(signals[4]!.aborted).toBe(false)
      expect(store.loading).toBe(false)
      expect(store.loadError).toBeNull()
    })

    it('aborted loads do not count as errors', async () => {
      vi.useFakeTimers()
      const store = useTodoStore()
      mockApi.fetchTodos.mockImplementation(delayed(page([makeTodo('x')]), 300))
      setFolder('c1')
      const first = store.loadTodos()
      setFolder('c2')
      const second = store.loadTodos()
      await vi.advanceTimersByTimeAsync(400)
      await Promise.all([first, second])
      expect(store.loadError).toBeNull()
    })

    it('drops a loadMore page that lands after the folder changed', async () => {
      vi.useFakeTimers()
      const store = useTodoStore()
      setFolder('c1')
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('c1-a')], 'http://api.test/api/notes/?cursor=2&folder=c1'))
      await store.loadTodos()

      let moreSignal: AbortSignal | undefined
      mockApi.fetchTodos.mockImplementationOnce((p: string, c: string | null, signal: AbortSignal) => {
        moreSignal = signal
        return delayed(page([makeTodo('c1-b')]), 300)(p, c, signal)
      })
      const more = store.loadMore()
      expect(store.loadingMore).toBe(true)

      setFolder('c2')
      mockApi.fetchTodos.mockImplementationOnce(delayed(page([makeTodo('c2-a')]), 100))
      const load = store.loadTodos()
      expect(moreSignal!.aborted).toBe(true)
      expect(store.loadingMore).toBe(false)

      await vi.advanceTimersByTimeAsync(400)
      await Promise.all([more, load])
      expect(store.todos.map((t) => t.uuid)).toEqual(['c2-a'])
    })

    it('a stale search response never replaces a newer search', async () => {
      vi.useFakeTimers()
      const store = useTodoStore()
      mockApi.fetchTodos.mockImplementation((params: string, cursor: string | null, signal: AbortSignal) => {
        const q = new URLSearchParams(params).get('search')!
        return delayed(page([makeTodo(`hit-${q}`)]), q === 'gro' ? 500 : 100)(params, cursor, signal)
      })
      const a = store.searchTodos('gro')
      const b = store.searchTodos('groceries')
      await vi.advanceTimersByTimeAsync(600)
      await Promise.all([a, b])
      expect(store.todos.map((t) => t.uuid)).toEqual(['hit-groceries'])
    })

    it('leaving search aborts the in-flight search and restores the list', async () => {
      vi.useFakeTimers()
      const store = useTodoStore()
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('a')]))
      await store.loadTodos()
      let searchSignal: AbortSignal | undefined
      mockApi.fetchTodos.mockImplementationOnce((p: string, c: string | null, signal: AbortSignal) => {
        searchSignal = signal
        return delayed(page([makeTodo('hit')]), 300)(p, c, signal)
      })
      const search = store.searchTodos('hello')
      store.restoreFromSearch()
      expect(searchSignal!.aborted).toBe(true)
      await vi.advanceTimersByTimeAsync(400)
      await search
      expect(store.todos.map((t) => t.uuid)).toEqual(['a'])
    })
  })

  describe('search cache (FE-10)', () => {
    it('serves a repeated query from the LRU for 60 s, keyed by include-archived', async () => {
      vi.useFakeTimers()
      const store = useTodoStore()
      mockApi.fetchTodos.mockResolvedValue(page([makeTodo('hit')]))

      await store.searchTodos('milk')
      store.restoreFromSearch()
      await store.searchTodos('milk')
      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(1)
      expect(store.todos.map((t) => t.uuid)).toEqual(['hit'])

      await store.searchTodos('milk', { includeArchived: true })
      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(2)

      vi.advanceTimersByTime(61_000)
      await store.searchTodos('milk')
      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(3)
    })

    it('drops cached results after a write', async () => {
      const store = useTodoStore()
      mockApi.fetchTodos.mockResolvedValue(page([makeTodo('hit')]))
      mockApi.createTodo.mockResolvedValue({ data: makeTodo('new') })
      await store.searchTodos('milk')
      await store.addTodo({ title: 'milk' })
      await store.searchTodos('milk')
      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(2)
    })
  })

  describe('stale-while-revalidate view cache (FE-03)', () => {
    const visit = async (store: ReturnType<typeof useTodoStore>, folder: string) => {
      setFolder(folder)
      await store.loadTodos()
    }
    const answerByFolder = () =>
      mockApi.fetchTodos.mockImplementation(async (params: string) => {
        const folder = new URLSearchParams(params).get('folder')!
        return page([makeTodo(`${folder}-1`, { folder }), makeTodo(`${folder}-2`, { folder })])
      })

    it('revisiting folders within 30 s renders from cache with no request', async () => {
      vi.useFakeTimers()
      answerByFolder()
      const store = useTodoStore()
      for (const f of ['c1', 'c2', 'c3', 'c4', 'c5']) await visit(store, f)
      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(5)

      for (const f of ['c1', 'c2', 'c3', 'c4', 'c5']) {
        setFolder(f)
        const p = store.loadTodos()
        // rendered synchronously from cache, no spinner
        expect(store.todos.map((t) => t.uuid)).toEqual([`${f}-1`, `${f}-2`])
        expect(store.initialLoad).toBe(false)
        await p
      }
      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(5)
    })

    it('shows the cached copy at once and revalidates in the background when older than 30 s', async () => {
      vi.useFakeTimers()
      answerByFolder()
      const store = useTodoStore()
      await visit(store, 'c1')
      await visit(store, 'c2')
      vi.advanceTimersByTime(31_000)

      mockApi.fetchTodos.mockImplementationOnce(delayed(page([makeTodo('c1-new', { folder: 'c1' })]), 200))
      setFolder('c1')
      const p = store.loadTodos()
      expect(store.todos.map((t) => t.uuid)).toEqual(['c1-1', 'c1-2'])
      expect(store.loading).toBe(true)
      expect(store.initialLoad).toBe(false)
      await vi.advanceTimersByTimeAsync(250)
      await p
      expect(store.todos.map((t) => t.uuid)).toEqual(['c1-new'])
    })

    it('pull-to-refresh refetches a fresh view', async () => {
      answerByFolder()
      const store = useTodoStore()
      await visit(store, 'c1')
      await store.refreshTodos()
      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(2)
    })

    it('joins a request for the same view that is already in flight', async () => {
      vi.useFakeTimers()
      mockApi.fetchTodos.mockImplementation(delayed(page([makeTodo('a')]), 100))
      const store = useTodoStore()
      setFolder('c1')
      const a = store.loadTodos()
      const b = store.loadTodos()
      await vi.advanceTimersByTimeAsync(150)
      await Promise.all([a, b])
      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(1)
    })

    it('skips background revalidation while rate limited and keeps the cached list', async () => {
      vi.useFakeTimers()
      answerByFolder()
      const store = useTodoStore()
      await visit(store, 'c1')
      await visit(store, 'c2')
      vi.advanceTimersByTime(31_000)
      noteRateLimited(60)
      await visit(store, 'c1')
      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(2)
      expect(store.todos.map((t) => t.uuid)).toEqual(['c1-1', 'c1-2'])
      expect(store.loadError).toBeNull()
    })

    it('an uncached view while rate limited shows the wait instead of the empty state', async () => {
      const store = useTodoStore()
      noteRateLimited(42)
      await visit(store, 'c9')
      expect(mockApi.fetchTodos).not.toHaveBeenCalled()
      expect(store.loadError).toMatch(/too many requests. try again in 4[12]s/)
    })

    it('a page-1 revalidation that finds nothing new keeps the further pages', async () => {
      vi.useFakeTimers()
      const store = useTodoStore()
      setFolder('c1')
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('a', { folder: 'c1' })], 'http://api.test/api/notes/?cursor=2'))
      await store.loadTodos()
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('b', { folder: 'c1' })], null))
      await store.loadMore()
      vi.advanceTimersByTime(31_000)
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('a', { folder: 'c1' })], 'http://api.test/api/notes/?cursor=2'))
      await store.revalidate()
      expect(store.todos.map((t) => t.uuid)).toEqual(['a', 'b'])
      expect(store.hasMore).toBe(false)
    })

    it('a revalidation with the same page-1 notes still takes their fresh content', async () => {
      vi.useFakeTimers()
      const store = useTodoStore()
      setFolder('c1')
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('a', { folder: 'c1' })], 'http://api.test/api/notes/?cursor=2'))
      await store.loadTodos()
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('b', { folder: 'c1' })], null))
      await store.loadMore()
      vi.advanceTimersByTime(31_000)
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('a', { folder: 'c1', title: 'edited elsewhere' })], 'http://api.test/api/notes/?cursor=2'))
      await store.revalidate()
      expect(store.todos.map((t) => t.title)).toEqual(['edited elsewhere', 'b'])
    })

    it('an edit does not schedule a folder revalidation; a move between buckets does', async () => {
      const store = useTodoStore()
      store.todos = [makeTodo('a')]
      mockApi.updateTodo.mockResolvedValue({ data: makeTodo('a', { title: 'x' }) })
      await store.updateTodo({ ...store.todos[0]!, title: 'x' })
      expect(folderStoreMock.revalidateSoon).not.toHaveBeenCalled()
      store.deleteTodo('a', false)
      expect(folderStoreMock.revalidateSoon).toHaveBeenCalledTimes(1)
    })

    describe('targeted invalidation', () => {
      it('create prepends to the cached folder list and bumps its count, without refetching', async () => {
        answerByFolder()
        folderStoreMock.folders = [{ uuid: 'c1', name: 'c1', is_default: false, note_count: 2 }]
        const store = useTodoStore()
        await visit(store, 'c1')
        await visit(store, 'c2')
        mockApi.createTodo.mockResolvedValue({ data: makeTodo('new', { folder: 'c1' }) })
        await store.addTodo({ title: 'new', folder: 'c1' })

        await visit(store, 'c1')
        expect(store.todos.map((t) => t.uuid)).toEqual(['new', 'c1-1', 'c1-2'])
        expect(mockApi.fetchTodos).toHaveBeenCalledTimes(2)
        expect(folderStoreMock.folders[0]!.note_count).toBe(3)
        expect(folderStoreMock.revalidateSoon).toHaveBeenCalled()
      })

      it('an edit updates every cached copy in place', async () => {
        mockApi.fetchTodos.mockImplementation(async (params: string) =>
          params === '' ? page([makeTodo('c1-1', { folder: 'c1' })]) : page([makeTodo('c1-1', { folder: 'c1' })]),
        )
        const store = useTodoStore()
        folderStoreMock.activeFolder = null
        await store.loadTodos() // all notes ('')
        await visit(store, 'c1')
        const note = store.todos[0]!
        mockApi.updateTodo.mockResolvedValue({ data: { ...note, title: 'edited' } })
        await store.updateTodo({ ...note, title: 'edited' })

        folderStoreMock.activeFolder = null
        await store.loadTodos()
        expect(store.todos[0]!.title).toBe('edited')
        expect(mockApi.fetchTodos).toHaveBeenCalledTimes(2)
      })

      it('delete removes the note from cached views, marks trash stale and moves the counts', async () => {
        const store = useTodoStore()
        mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('x', { deleted: true })]))
        await store.fetchTrash()
        folderStoreMock.trashCount = 1
        folderStoreMock.folders = [{ uuid: 'c1', name: 'c1', is_default: false, note_count: 2 }]
        answerByFolder()
        store.setFilterType('all')
        await visit(store, 'c1')

        store.deleteTodo('c1-1', false)
        expect(folderStoreMock.trashCount).toBe(2)
        expect(folderStoreMock.folders[0]!.note_count).toBe(1)

        mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('c1-1', { deleted: true }), makeTodo('x', { deleted: true })]))
        const calls = mockApi.fetchTodos.mock.calls.length
        await store.fetchTrash()
        // trash was stale: shown at once, then refetched
        expect(mockApi.fetchTodos).toHaveBeenCalledTimes(calls + 1)
        expect(store.todos.map((t) => t.uuid)).toEqual(['c1-1', 'x'])
      })

      it('archive moves the note out of cached folder views and marks archive stale', async () => {
        answerByFolder()
        const store = useTodoStore()
        mockApi.fetchTodos.mockResolvedValueOnce(page([]))
        await store.fetchArchived()
        store.setFilterType('all')
        answerByFolder()
        folderStoreMock.activeFolder = null
        await store.loadTodos() // '' view
        await visit(store, 'c1')
        mockApi.archiveNote.mockResolvedValue({})
        await store.archiveNote('c1-1')
        expect(folderStoreMock.archiveCount).toBe(1)

        folderStoreMock.activeFolder = null
        const calls = mockApi.fetchTodos.mock.calls.length
        await store.loadTodos()
        expect(store.todos.some((t) => t.uuid === 'c1-1')).toBe(false)
        expect(mockApi.fetchTodos).toHaveBeenCalledTimes(calls) // still fresh, edited in place
      })

      it('resetCaches (logout) forgets every view', async () => {
        answerByFolder()
        const store = useTodoStore()
        await visit(store, 'c1')
        store.resetCaches()
        await visit(store, 'c1')
        expect(mockApi.fetchTodos).toHaveBeenCalledTimes(2)
      })
    })
  })

  describe('parallel boot (FE-05)', () => {
    it('the notes page joins the prefetched first page instead of sending its own', async () => {
      vi.useFakeTimers()
      mockApi.fetchTodos.mockImplementation(delayed(page([makeTodo('a')]), 300))
      const store = useTodoStore()
      folderStoreMock.activeFolder = null
      const prefetch = store.prefetchNotes('folder=f-notes')

      await vi.advanceTimersByTimeAsync(100)
      folderStoreMock.activeFolder = { uuid: 'f-notes', name: 'notes', is_default: true }
      const pageLoad = store.loadTodos()
      await vi.advanceTimersByTimeAsync(300)
      await Promise.all([prefetch, pageLoad])

      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(1)
      expect(store.todos.map((t) => t.uuid)).toEqual(['a'])

      // and once it landed, the page load is served from the fresh cache
      await store.loadTodos()
      expect(mockApi.fetchTodos).toHaveBeenCalledTimes(1)
    })
  })

  describe('infinite scroll keeps loaded pages on revalidation', () => {
    const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => makeTodo(`n${from + i}`))

    it('keeps page 2 when page 1 comes back with a new note', async () => {
      vi.useFakeTimers()
      mockApi.fetchTodos.mockResolvedValueOnce(page(ids(0, 20), 'http://api.test/api/notes/?cursor=p2'))
      const store = useTodoStore()
      await store.loadTodos()
      mockApi.fetchTodos.mockResolvedValueOnce(page(ids(20, 20), 'http://api.test/api/notes/?cursor=p3'))
      await store.loadMore()
      expect(store.todos).toHaveLength(40)

      vi.advanceTimersByTime(31_000)
      // Another device added a note: page 1 now starts with it and n19 moved to page 2
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('new'), ...ids(0, 19)], 'http://api.test/api/notes/?cursor=p2b'))
      await store.revalidate()

      expect(store.todos.map((t) => t.uuid)).toEqual(['new', ...ids(0, 20).map((t) => t.uuid), ...ids(20, 20).map((t) => t.uuid)])
      expect(store.hasMore).toBe(true)
    })

    it('does not duplicate a note that moved into page 1', async () => {
      vi.useFakeTimers()
      mockApi.fetchTodos.mockResolvedValueOnce(page(ids(0, 20), 'http://api.test/api/notes/?cursor=p2'))
      const store = useTodoStore()
      await store.loadTodos()
      mockApi.fetchTodos.mockResolvedValueOnce(page(ids(20, 20), 'http://api.test/api/notes/?cursor=p3'))
      await store.loadMore()

      vi.advanceTimersByTime(31_000)
      // n25 was pinned/edited elsewhere and is now first
      mockApi.fetchTodos.mockResolvedValueOnce(page([makeTodo('n25'), ...ids(0, 19)]))
      await store.revalidate()

      const uuids = store.todos.map((t) => t.uuid)
      expect(uuids.filter((u) => u === 'n25')).toHaveLength(1)
      expect(uuids).toHaveLength(40)
    })
  })
})
