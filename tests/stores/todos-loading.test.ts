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
}
vi.stubGlobal('useTodoApi', () => mockApi)
vi.stubGlobal('useReminders', () => ({ schedule: vi.fn(), cancel: vi.fn(), syncAll: vi.fn(), syncFromServer: vi.fn() }))

// Reactive like the real Pinia store, so the todo store's computed filterParams follows folder changes.
const folderStoreMock = reactive({
  activeFolder: { uuid: 'f-notes', name: 'notes', is_default: true } as { uuid: string; name: string; is_default: boolean } | null,
  folders: [] as { uuid: string; name: string; is_default: boolean; note_count?: number }[],
})
vi.stubGlobal('useFolderStore', () => folderStoreMock)

describe('todo list loading', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    resetRateLimit()
    folderStoreMock.activeFolder = { uuid: 'f-notes', name: 'notes', is_default: true }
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
})
