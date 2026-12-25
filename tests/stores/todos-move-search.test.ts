import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { Todo } from '~/types'
import type { Folder } from '~/types/folder'
import { useTodoStore } from '~/stores/todos'

const makeTodo = (overrides: Partial<Todo> & { uuid: string }): Todo => ({
  folder: null,
  title: '',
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

const makeFolder = (overrides: Partial<Folder> & { uuid: string; name: string }): Folder => ({
  is_default: false,
  order: 1,
  is_archived: false,
  note_count: 0,
  created_at: '2026-01-01T00:00:00Z',
  ...overrides,
})

const mockApi = {
  fetchTodos: vi.fn(),
  updateTodo: vi.fn(),
  fetchFolders: vi.fn().mockResolvedValue({ data: [] }),
}
vi.stubGlobal('useTodoApi', () => mockApi)

const notes = makeFolder({ uuid: 'f-notes', name: 'notes', is_default: true, note_count: 2 })
const reminders = makeFolder({ uuid: 'f-reminders', name: 'reminders', is_default: true })
const work = makeFolder({ uuid: 'f-work', name: 'work', note_count: 0 })

const folderStoreMock: { activeFolder: Folder | null; folders: Folder[] } = { activeFolder: null, folders: [] }
vi.stubGlobal('useFolderStore', () => folderStoreMock)

describe('moveTodo', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    folderStoreMock.folders = [{ ...notes }, { ...reminders }, { ...work }]
    folderStoreMock.activeFolder = folderStoreMock.folders[0]!
  })

  it('sends PATCH {folder} and removes the note from the folder view', async () => {
    const todo = makeTodo({ uuid: 'n1', folder: 'f-notes' })
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, folder: 'f-work' } })
    const store = useTodoStore()
    store.todos = [todo, makeTodo({ uuid: 'n2', folder: 'f-notes' })]

    const promise = store.moveTodo('n1', 'f-work')
    // optimistic: gone before the request resolves
    expect(store.todos.map((t) => t.uuid)).toEqual(['n2'])
    await promise

    expect(mockApi.updateTodo).toHaveBeenCalledWith('n1', { folder: 'f-work' })
    expect(store.todos.map((t) => t.uuid)).toEqual(['n2'])
    expect(folderStoreMock.folders.find((f) => f.uuid === 'f-notes')!.note_count).toBe(1)
    expect(folderStoreMock.folders.find((f) => f.uuid === 'f-work')!.note_count).toBe(1)
  })

  it('rolls back position and counts on error', async () => {
    mockApi.updateTodo.mockRejectedValue(new Error('400'))
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'n0', folder: 'f-notes' }), makeTodo({ uuid: 'n1', folder: 'f-notes' })]

    await expect(store.moveTodo('n1', 'f-work')).rejects.toThrow('move failed')

    expect(store.todos.map((t) => t.uuid)).toEqual(['n0', 'n1'])
    expect(store.todos[1]!.folder).toBe('f-notes')
    expect(folderStoreMock.folders.find((f) => f.uuid === 'f-notes')!.note_count).toBe(2)
    expect(folderStoreMock.folders.find((f) => f.uuid === 'f-work')!.note_count).toBe(0)
  })

  it('keeps the note in the reminders view and updates its folder', async () => {
    folderStoreMock.activeFolder = folderStoreMock.folders[1]!
    const todo = makeTodo({ uuid: 'n1', folder: 'f-notes', reminder_at: '2030-01-01T00:00:00Z' })
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, folder: 'f-work' } })
    const store = useTodoStore()
    store.todos = [todo]

    await store.moveTodo('n1', 'f-work')

    expect(store.todos).toHaveLength(1)
    expect(store.todos[0]!.folder).toBe('f-work')
  })

  it('is a no-op when moving to the current folder', async () => {
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'n1', folder: 'f-notes' })]
    await store.moveTodo('n1', 'f-notes')
    expect(mockApi.updateTodo).not.toHaveBeenCalled()
    expect(store.todos).toHaveLength(1)
  })

  it('reinserts a note that left the view when moved back (undo)', async () => {
    const todo = makeTodo({ uuid: 'n1', folder: 'f-notes' })
    mockApi.updateTodo.mockResolvedValueOnce({ data: { ...todo, folder: 'f-work' } })
    mockApi.updateTodo.mockResolvedValueOnce({ data: todo })
    const store = useTodoStore()
    store.todos = [todo]

    await store.moveTodo('n1', 'f-work')
    expect(store.todos).toHaveLength(0)
    await store.moveTodo('n1', 'f-notes', { ...todo, folder: 'f-work' })

    expect(mockApi.updateTodo).toHaveBeenLastCalledWith('n1', { folder: 'f-notes' })
    expect(store.todos.map((t) => t.uuid)).toEqual(['n1'])
    expect(folderStoreMock.folders.find((f) => f.uuid === 'f-notes')!.note_count).toBe(2)
    expect(folderStoreMock.folders.find((f) => f.uuid === 'f-work')!.note_count).toBe(0)
  })
})

describe('searchTodos', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    folderStoreMock.folders = [{ ...notes }, { ...reminders }, { ...work }]
    folderStoreMock.activeFolder = folderStoreMock.folders[1]!
  })

  it('searches across folders (no folder param), even in the reminders folder', async () => {
    mockApi.fetchTodos.mockResolvedValue({ data: [] })
    const store = useTodoStore()
    await store.searchTodos('milk run')
    const params = new URLSearchParams(mockApi.fetchTodos.mock.calls[0]![0])
    expect(params.get('search')).toBe('milk run')
    expect(params.has('folder')).toBe(false)
    expect(params.has('has_reminder')).toBe(false)
    expect(params.has('include_archived')).toBe(false)
  })

  it('sends include_archived=true and keeps archived results visible', async () => {
    mockApi.fetchTodos.mockResolvedValue({
      data: [makeTodo({ uuid: 'a1', is_archived: true }), makeTodo({ uuid: 'n1' })],
    })
    const store = useTodoStore()
    await store.searchTodos('x', { includeArchived: true })
    const params = new URLSearchParams(mockApi.fetchTodos.mock.calls[0]![0])
    expect(params.get('include_archived')).toBe('true')
    expect(store.filteredTodos.map((t) => t.uuid)).toEqual(['a1', 'n1'])
  })

  it('restores the pre-search list and hides archived again on exit', async () => {
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'n1' })]
    mockApi.fetchTodos.mockResolvedValue({ data: [makeTodo({ uuid: 'a1', is_archived: true })] })
    await store.searchTodos('x', { includeArchived: true })
    store.restoreFromSearch()
    expect(store.todos.map((t) => t.uuid)).toEqual(['n1'])
    store.todos = [makeTodo({ uuid: 'a1', is_archived: true })]
    expect(store.filteredTodos).toHaveLength(0)
  })

  it('ignores a stale response that resolves after search was exited', async () => {
    let resolve!: (v: unknown) => void
    mockApi.fetchTodos.mockReturnValue(new Promise((r) => (resolve = r)))
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'n1' })]
    const pending = store.searchTodos('slow')
    store.restoreFromSearch()
    resolve({ data: [makeTodo({ uuid: 'late' })] })
    await pending
    expect(store.todos.map((t) => t.uuid)).toEqual(['n1'])
  })
})
