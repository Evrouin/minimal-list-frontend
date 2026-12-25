import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { Todo } from '~/types'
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

const mockApi = {
  fetchTodos: vi.fn(),
  createTodo: vi.fn(),
  updateTodo: vi.fn(),
  deleteTodo: vi.fn(),
  bulkDelete: vi.fn(),
  bulkPin: vi.fn(),
  bulkRestore: vi.fn(),
  bulkReorder: vi.fn(),
  archiveNote: vi.fn(),
  unarchiveNote: vi.fn(),
  snoozeNote: vi.fn(),
  advanceReminder: vi.fn(),
  fetchFolders: vi.fn().mockResolvedValue({ data: [] }),
}

vi.stubGlobal('useTodoApi', () => mockApi)

const mockReminders = {
  schedule: vi.fn(),
  cancel: vi.fn(),
  syncAll: vi.fn(),
  syncFromServer: vi.fn(),
}

vi.stubGlobal('useReminders', () => mockReminders)

const folderStoreMock = {
  activeFolder: null,
  folders: [] as { uuid: string; name: string; is_default: boolean }[],
}

vi.stubGlobal('useFolderStore', () => folderStoreMock)

describe('Todo Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    folderStoreMock.folders = []
  })

  it('should initialize with empty todos', () => {
    const store = useTodoStore()
    expect(store.todos).toEqual([])
    expect(store.filterType).toBe('all')
  })

  it('should load todos from API', async () => {
    mockApi.fetchTodos.mockResolvedValue({
      data: [makeTodo({ uuid: 'test-uuid-1', title: 'test', body: 'body' })],
    })
    const store = useTodoStore()
    await store.loadTodos()
    expect(store.todos).toHaveLength(1)
    expect(store.todos[0]!.title).toBe('test')
    expect(store.todos[0]!.editing).toBe(false)
  })

  it('should set loading state during loadTodos', async () => {
    mockApi.fetchTodos.mockResolvedValue({ data: [] })
    const store = useTodoStore()
    const promise = store.loadTodos()
    expect(store.loading).toBe(true)
    await promise
    expect(store.loading).toBe(false)
  })

  it('should add a todo via API', async () => {
    const newTodo = makeTodo({ uuid: 'test-uuid-1', title: 'new', body: 'body' })
    mockApi.createTodo.mockResolvedValue({ data: newTodo })
    const store = useTodoStore()
    await store.addTodo({ title: 'new', body: 'body' })
    expect(mockApi.createTodo).toHaveBeenCalledWith({ title: 'new', body: 'body' })
    expect(store.todos).toHaveLength(1)
    expect(store.todos[0]!.title).toBe('new')
  })

  it('should optimistically update and call API', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', title: 'original', body: 'body' })
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, title: 'updated' } })
    const store = useTodoStore()
    store.todos = [todo]
    await store.updateTodo({ ...todo, title: 'updated' })
    expect(store.todos[0]!.title).toBe('updated')
  })

  it('should rollback on update failure', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', title: 'original', body: 'body' })
    mockApi.updateTodo.mockRejectedValue(new Error('fail'))
    const store = useTodoStore()
    store.todos = [todo]
    await expect(store.updateTodo({ ...todo, title: 'updated' })).rejects.toThrow()
    expect(store.todos[0]!.title).toBe('original')
  })

  it('should toggle todo completion', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', title: 'test', body: 'body' })
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, completed: true } })
    const store = useTodoStore()
    store.todos = [todo]
    await store.toggleTodoCompletion('test-uuid-1')
    expect(store.todos[0]!.completed).toBe(true)
  })

  it('should dismiss reminder when completing a note with reminder_at', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', reminder_at: '2026-01-01T00:00:00Z' })
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, completed: true, reminder_at: null } })
    const store = useTodoStore()
    store.todos = [todo]
    await store.toggleTodoCompletion('test-uuid-1')
    const call = mockApi.updateTodo.mock.calls[0]!
    expect(call[1]).toMatchObject({ completed: true, reminder_at: null })
  })

  it('should send recurrence_rule on update', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', reminder_at: '2030-01-01T09:00:00Z', recurrence_rule: 'none' })
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, recurrence_rule: 'weekly' } })
    const store = useTodoStore()
    store.todos = [todo]
    await store.updateTodo({ ...todo, recurrence_rule: 'weekly' })
    const call = mockApi.updateTodo.mock.calls[0]!
    expect(call[1]).toMatchObject({ recurrence_rule: 'weekly' })
    expect(call[1]).not.toHaveProperty('completed')
  })

  it('should send recurrence_rule in multipart updates', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', reminder_at: '2030-01-01T09:00:00Z', recurrence_rule: 'daily' })
    mockApi.updateTodo.mockResolvedValue({ data: todo })
    const store = useTodoStore()
    store.todos = [todo]
    await store.updateTodo({ ...todo }, new File(['x'], 'a.png', { type: 'image/png' }))
    const fd = mockApi.updateTodo.mock.calls[0]![1] as FormData
    expect(fd.get('recurrence_rule')).toBe('daily')
    expect(fd.get('reminder_at')).toBe('2030-01-01T09:00:00Z')
  })

  it('should drop recurrence when the reminder is cleared', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', reminder_at: '2030-01-01T09:00:00Z', recurrence_rule: 'daily' })
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, reminder_at: null, recurrence_rule: 'none' } })
    const store = useTodoStore()
    store.todos = [todo]
    await store.updateTodo({ ...todo, reminder_at: null })
    expect(mockApi.updateTodo.mock.calls[0]![1]).toMatchObject({ reminder_at: null, recurrence_rule: 'none', snoozed_until: null })
  })

  it('should stop recurrence when completing a recurring note', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', reminder_at: '2030-01-01T09:00:00Z', recurrence_rule: 'daily' })
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, completed: true, reminder_at: null, recurrence_rule: 'none' } })
    const store = useTodoStore()
    store.todos = [todo]
    await store.toggleTodoCompletion('test-uuid-1')
    expect(mockApi.updateTodo.mock.calls[0]![1]).toMatchObject({
      completed: true,
      reminder_at: null,
      recurrence_rule: 'none',
      snoozed_until: null,
    })
  })

  it('should store snoozed_until from the snooze response', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', reminder_at: '2020-01-01T09:00:00Z' })
    const until = '2030-01-01T09:15:00Z'
    mockApi.snoozeNote.mockResolvedValue({ data: { ...todo, snoozed_until: until } })
    const store = useTodoStore()
    store.todos = [todo]
    await store.snoozeTodo('test-uuid-1', until)
    expect(mockApi.snoozeNote).toHaveBeenCalledWith('test-uuid-1', until)
    expect(store.todos[0]!.snoozed_until).toBe(until)
  })

  it('should keep the sent snooze when the response has no note', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', reminder_at: '2020-01-01T09:00:00Z' })
    const until = '2030-01-01T09:15:00Z'
    mockApi.snoozeNote.mockResolvedValue({ success: true })
    const store = useTodoStore()
    store.todos = [todo]
    await store.snoozeTodo('test-uuid-1', until)
    expect(store.todos[0]!.snoozed_until).toBe(until)
  })

  it('should advance a due recurring reminder once', async () => {
    const todo = makeTodo({ uuid: 'test-uuid-1', reminder_at: '2020-01-01T09:00:00Z', recurrence_rule: 'daily' })
    const next = { ...todo, reminder_at: '2099-01-01T09:00:00Z' }
    mockApi.advanceReminder.mockResolvedValue({ data: next })
    const store = useTodoStore()
    store.todos = [todo]
    const [a, b] = await Promise.all([store.advanceReminder(todo), store.advanceReminder(todo)])
    expect(mockApi.advanceReminder).toHaveBeenCalledTimes(1)
    expect(a).toEqual(next)
    expect(b).toEqual(next)
    expect(store.todos[0]!.reminder_at).toBe('2099-01-01T09:00:00Z')
    // a stale copy must not advance again
    expect(await store.advanceReminder(todo)).toBeNull()
    expect(mockApi.advanceReminder).toHaveBeenCalledTimes(1)
  })

  it('should not advance non-recurring or future reminders', async () => {
    const store = useTodoStore()
    expect(await store.advanceReminder(makeTodo({ uuid: 'a', reminder_at: '2020-01-01T09:00:00Z' }))).toBeNull()
    expect(
      await store.advanceReminder(makeTodo({ uuid: 'b', reminder_at: '2099-01-01T09:00:00Z', recurrence_rule: 'weekly' })),
    ).toBeNull()
    expect(mockApi.advanceReminder).not.toHaveBeenCalled()
  })

  it('should cancel the reminder when archiving', async () => {
    mockApi.archiveNote.mockResolvedValue({ data: {} })
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'test-uuid-1', reminder_at: '2099-01-01T09:00:00Z' })]
    const dismissed: string[] = []
    store.onReminderDismissed((uuid) => dismissed.push(uuid))
    await store.archiveNote('test-uuid-1')
    expect(mockReminders.cancel).toHaveBeenCalledWith('test-uuid-1')
    expect(dismissed).toEqual(['test-uuid-1'])
  })

  it('should reschedule from the server copy when unarchiving', async () => {
    const restored = makeTodo({ uuid: 'test-uuid-1', reminder_at: '2099-01-01T09:00:00Z' })
    mockApi.unarchiveNote.mockResolvedValue({ data: restored })
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'test-uuid-1', is_archived: true, reminder_at: '2099-01-01T09:00:00Z' })]
    await store.unarchiveNote('test-uuid-1')
    expect(mockReminders.schedule).toHaveBeenCalledWith(expect.objectContaining({ uuid: 'test-uuid-1', is_archived: false }))
  })

  it('should put the note back when an archive is undone', async () => {
    const note = makeTodo({ uuid: 'test-uuid-1' })
    mockApi.archiveNote.mockResolvedValue({ data: {} })
    mockApi.unarchiveNote.mockResolvedValue({ data: note })
    const store = useTodoStore()
    store.todos = [note]
    const removed = await store.archiveNote('test-uuid-1')
    expect(store.todos).toHaveLength(0)
    await store.unarchiveNote('test-uuid-1', removed ?? undefined)
    expect(store.todos.map((t) => t.uuid)).toEqual(['test-uuid-1'])
  })

  it('should hide notes and cancel reminders of an archived folder', () => {
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'a', folder: 'f1', reminder_at: '2099-01-01T09:00:00Z' }), makeTodo({ uuid: 'b', folder: 'f2' })]
    store.markFolderArchived('f1')
    expect(store.todos.find((t) => t.uuid === 'a')!.is_archived).toBe(true)
    expect(store.todos.find((t) => t.uuid === 'b')!.is_archived).toBe(false)
    expect(mockReminders.cancel).toHaveBeenCalledWith('a')
    expect(mockReminders.cancel).not.toHaveBeenCalledWith('b')
  })

  it('should cancel the reminder after a delete is committed', async () => {
    mockApi.deleteTodo.mockResolvedValue({ data: { success: true } })
    const store = useTodoStore()
    await store.deleteTodoCommit('test-uuid-1')
    expect(mockReminders.cancel).toHaveBeenCalledWith('test-uuid-1')
  })

  it('should complete a task when every checklist item is checked', async () => {
    folderStoreMock.folders = [{ uuid: 'tasks-uuid', name: 'tasks', is_default: true }]
    const todo = makeTodo({ uuid: 'test-uuid-1', folder: 'tasks-uuid', body: '<ul data-type="taskList"><li data-checked="false" data-type="taskItem">a</li></ul>' })
    const body = '<ul data-type="taskList"><li data-checked="true" data-type="taskItem">a</li></ul>'
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, body, completed: true } })
    const store = useTodoStore()
    store.todos = [todo]
    await store.updateTodo({ ...todo, body })
    expect(mockApi.updateTodo.mock.calls[0]![1]).toMatchObject({ completed: true, body })
  })

  it('should not auto-complete outside the tasks folder', async () => {
    folderStoreMock.folders = [{ uuid: 'notes-uuid', name: 'notes', is_default: true }]
    const todo = makeTodo({ uuid: 'test-uuid-1', folder: 'notes-uuid', body: '' })
    const body = '<ul data-type="taskList"><li data-checked="true" data-type="taskItem">a</li></ul>'
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, body } })
    const store = useTodoStore()
    store.todos = [todo]
    await store.updateTodo({ ...todo, body })
    expect(mockApi.updateTodo.mock.calls[0]![1]).not.toHaveProperty('completed')
  })

  it('should leave completion alone when an item is unchecked', async () => {
    folderStoreMock.folders = [{ uuid: 'tasks-uuid', name: 'tasks', is_default: true }]
    const todo = makeTodo({
      uuid: 'test-uuid-1',
      folder: 'tasks-uuid',
      completed: true,
      body: '<ul data-type="taskList"><li data-checked="true" data-type="taskItem">a</li></ul>',
    })
    const body = '<ul data-type="taskList"><li data-checked="false" data-type="taskItem">a</li></ul>'
    mockApi.updateTodo.mockResolvedValue({ data: { ...todo, body } })
    const store = useTodoStore()
    store.todos = [todo]
    await store.updateTodo({ ...todo, body })
    expect(mockApi.updateTodo.mock.calls[0]![1]).not.toHaveProperty('completed')
    expect(store.todos[0]!.completed).toBe(true)
  })

  it('should fetch trash and set filterType to deleted', async () => {
    mockApi.fetchTodos.mockResolvedValue({
      data: [makeTodo({ uuid: 'test-uuid-1', deleted: true })],
    })
    const store = useTodoStore()
    await store.fetchTrash()
    expect(mockApi.fetchTodos).toHaveBeenCalledWith('deleted_only=true', undefined, expect.any(AbortSignal))
    expect(store.filterType).toBe('deleted')
    expect(store.todos).toHaveLength(1)
  })

  it('should fetch archived and set filterType to archived', async () => {
    mockApi.fetchTodos.mockResolvedValue({
      data: [makeTodo({ uuid: 'test-uuid-1', is_archived: true })],
    })
    const store = useTodoStore()
    await store.fetchArchived()
    expect(mockApi.fetchTodos).toHaveBeenCalledWith('archived_only=true', undefined, expect.any(AbortSignal))
    expect(store.filterType).toBe('archived')
    expect(store.todos).toHaveLength(1)
  })

  it('should archive a note optimistically', async () => {
    mockApi.archiveNote.mockResolvedValue({ data: {} })
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'test-uuid-1' })]
    await store.archiveNote('test-uuid-1')
    expect(store.todos).toHaveLength(0)
    expect(mockApi.archiveNote).toHaveBeenCalledWith('test-uuid-1')
  })

  it('should rollback archive on failure', async () => {
    mockApi.archiveNote.mockRejectedValue(new Error('fail'))
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'test-uuid-1' })]
    await expect(store.archiveNote('test-uuid-1')).rejects.toThrow()
    expect(store.todos).toHaveLength(1)
  })

  it('should clearTodos', () => {
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'test-uuid-1' })]
    store.clearTodos()
    expect(store.todos).toHaveLength(0)
  })

  it('should reorder pinned todos and call bulkReorder', async () => {
    const todos = [
      makeTodo({ uuid: 'test-uuid-1', pinned: true, order_id: 3 }),
      makeTodo({ uuid: 'test-uuid-2', pinned: true, order_id: 2 }),
      makeTodo({ uuid: 'test-uuid-3', order_id: 1 }),
    ]
    mockApi.bulkReorder.mockResolvedValue({ success: true })
    const store = useTodoStore()
    store.todos = todos
    const snapshot = store.reorderTodosBySection('pinned', ['test-uuid-1'])
    await store.bulkReorderCommit('test-uuid-1', 2, true)
    expect(mockApi.bulkReorder).toHaveBeenCalledWith('test-uuid-1', 2, true)
    expect(store.todos.find((t) => t.uuid === 'test-uuid-2')!.order_id).toBeGreaterThan(
      store.todos.find((t) => t.uuid === 'test-uuid-1')!.order_id!,
    )
    expect(snapshot[0]!.uuid).toBe('test-uuid-1')
  })

  it('should rollback reorder on failure', async () => {
    const todos = [
      makeTodo({ uuid: 'test-uuid-1', pinned: true, order_id: 2 }),
      makeTodo({ uuid: 'test-uuid-2', pinned: true, order_id: 1 }),
    ]
    mockApi.bulkReorder.mockRejectedValue(new Error('fail'))
    const store = useTodoStore()
    store.todos = todos
    const snapshot = store.reorderTodosBySection('pinned', ['test-uuid-1'])
    await expect(store.bulkReorderCommit('test-uuid-1', 2, true)).rejects.toThrow()
    store.reorderRollback(snapshot)
    expect(store.todos[0]!.uuid).toBe('test-uuid-1')
    expect(store.todos[1]!.uuid).toBe('test-uuid-2')
  })

  it('should soft delete (optimistic)', () => {
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'test-uuid-1' })]
    store.deleteTodo('test-uuid-1', false)
    expect(store.todos[0]!.deleted).toBe(true)
  })

  it('should permanently delete (optimistic)', () => {
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'test-uuid-1', deleted: true })]
    store.deleteTodo('test-uuid-1', true)
    expect(store.todos).toHaveLength(0)
  })

  it('should rollback on delete', () => {
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'test-uuid-1' })]
    const snapshot = store.deleteTodo('test-uuid-1', false)
    expect(store.todos[0]!.deleted).toBe(true)
    store.deleteTodoRollback(snapshot)
    expect(store.todos[0]!.deleted).toBe(false)
  })

  it('should filter todos correctly', () => {
    const store = useTodoStore()
    store.todos = [
      makeTodo({ uuid: 'test-uuid-1', title: 'active' }),
      makeTodo({ uuid: 'test-uuid-2', title: 'completed', completed: true }),
      makeTodo({ uuid: 'test-uuid-3', title: 'deleted', deleted: true }),
      makeTodo({ uuid: 'test-uuid-4', title: 'archived', is_archived: true }),
    ]

    store.filterType = 'all'
    expect(store.filteredTodos).toHaveLength(2)

    store.filterType = 'active'
    expect(store.filteredTodos).toHaveLength(1)
    expect(store.filteredTodos[0]!.title).toBe('active')

    store.filterType = 'completed'
    expect(store.filteredTodos).toHaveLength(1)
    expect(store.filteredTodos[0]!.title).toBe('completed')

    store.filterType = 'deleted'
    expect(store.filteredTodos).toHaveLength(1)
    expect(store.filteredTodos[0]!.title).toBe('deleted')

    store.filterType = 'archived'
    // archived bypasses client filter — API pre-filters; all todos in store pass through
    expect(store.filteredTodos).toHaveLength(4)
  })

  it('pin and completion toggles send only the changed fields (FE-13)', async () => {
    const todo = makeTodo({ uuid: 'n1', title: 't', body: '<p>long body</p>', link_previews: [] })
    const store = useTodoStore()
    store.todos = [todo]
    mockApi.updateTodo.mockResolvedValueOnce({ data: { ...todo, pinned: true } })
    await store.togglePin('n1')
    expect(mockApi.updateTodo).toHaveBeenLastCalledWith('n1', { pinned: true })
    expect(store.todos[0]!.pinned).toBe(true)

    mockApi.updateTodo.mockResolvedValueOnce({ data: { ...todo, pinned: true, completed: true } })
    await store.toggleTodoCompletion('n1')
    expect(mockApi.updateTodo).toHaveBeenLastCalledWith('n1', { completed: true, reminder_at: null, snoozed_until: null, recurrence_rule: 'none' })

    mockApi.updateTodo.mockResolvedValueOnce({ data: { ...todo, pinned: true, completed: false } })
    await store.toggleTodoCompletion('n1')
    expect(mockApi.updateTodo).toHaveBeenLastCalledWith('n1', { completed: false })
  })

  it('rolls back a failed toggle', async () => {
    const store = useTodoStore()
    store.todos = [makeTodo({ uuid: 'n1' })]
    mockApi.updateTodo.mockRejectedValueOnce(new Error('500'))
    await expect(store.togglePin('n1')).rejects.toThrow()
    expect(store.todos[0]!.pinned).toBe(false)
  })

  it('setLinkPreviews patches link_previews only (FE-12)', async () => {
    const todo = makeTodo({ uuid: 'n1', body: '<p>https://a.test</p>' })
    const store = useTodoStore()
    store.todos = [todo]
    const lp = [{ url: 'https://a.test', title: 'a', description: '', image: '', domain: 'a.test' }]
    mockApi.updateTodo.mockResolvedValueOnce({ data: { ...todo, link_previews: lp } })
    await store.setLinkPreviews('n1', lp)
    expect(mockApi.updateTodo).toHaveBeenCalledWith('n1', { link_previews: lp })
    expect(store.todos[0]!.link_previews).toEqual(lp)
  })
})
