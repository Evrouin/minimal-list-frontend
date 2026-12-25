import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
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
const rateLimitError = () => Object.assign(new Error('too many requests. try again in 30s'), { statusCode: 429, code: 'rate_limited', retryAfter: 30 })

const mockApi = {
  fetchTodos: vi.fn(),
  updateTodo: vi.fn(),
  createTodo: vi.fn(),
}
vi.stubGlobal('useTodoApi', () => mockApi)
vi.stubGlobal('useReminders', () => ({ schedule: vi.fn(), cancel: vi.fn(), syncAll: vi.fn(), syncFromServer: vi.fn() }))

const folderStoreMock = {
  activeFolder: { uuid: 'f-notes', name: 'notes', is_default: true } as { uuid: string; name: string; is_default: boolean } | null,
  folders: [] as { uuid: string; name: string; is_default: boolean; note_count?: number }[],
}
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
})
