import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Todo } from '../types'
import { needsAdvance } from '../utils/reminders'
import { allTasksChecked } from '../utils/checklist'
import { isRateLimited } from '../composables/useRateLimit'
import { isAbortError } from '../utils/retryPolicy'
import { createLru } from '../utils/lru'

export const useTodoStore = defineStore('todo', () => {
  const todos = ref<Todo[]>([])
  const loading = ref(false)
  const initialLoad = ref(true)
  const loadingMore = ref(false)
  const nextCursor = ref<string | null>(null)
  const filterType = ref<'all' | 'active' | 'completed' | 'deleted' | 'archived'>('all')
  const filterOptions = ['all', 'active', 'completed', 'deleted', 'archived'] as const
  const api = useTodoApi()
  const pendingReorder = ref<string[] | null>(null)
  const pendingReorderKey = 'todo-order-pending'
  const refreshing = ref(false)
  const gridVersion = ref(0)
  /** Message of the last failed list load; the list shows an error state instead of "no notes". */
  const loadError = ref<string | null>(null)
  const errorMessage = (e: unknown) => (e as Error)?.message || 'failed to load notes'
  /** The last list load, re-run by the error state's "try again". */
  let lastLoad: () => Promise<void> = () => Promise.resolve()
  const retryLoad = () => lastLoad()

  const cache = new Map<string, { todos: Todo[]; cursor: string | null }>()

  const cacheKey = computed(() => {
    const folderStore = useFolderStore()
    const folder = folderStore.activeFolder?.uuid ?? 'default'
    return `${filterType.value}:${folder}`
  })

  // Clear cache + reset list when active folder changes (skip if already empty or on trash/archive views)
  watch(
    () => useFolderStore().activeFolder?.uuid,
    () => {
      cache.clear()
      if (todos.value.length && filterType.value !== 'deleted' && filterType.value !== 'archived') {
        todos.value = []
        nextCursor.value = null
      }
    },
  )

  const hasMore = computed(() => !!nextCursor.value)

  const filterParams = computed(() => {
    const folderStore = useFolderStore()
    const activeFolder = folderStore.activeFolder
    const folderParam = activeFolder ? `folder=${activeFolder.uuid}` : ''

    if (activeFolder?.is_default && activeFolder.name === 'reminders') {
      return 'has_reminder=true'
    }

    switch (filterType.value) {
      case 'active':
        return [folderParam, 'completed=false'].filter(Boolean).join('&')
      case 'completed':
        return [folderParam, 'completed=true'].filter(Boolean).join('&')
      case 'deleted':
        return 'deleted_only=true'
      default:
        return folderParam
    }
  })

  const cursorOf = (next?: string | null) => (next ? new URL(next).pathname + new URL(next).search : null)

  /**
   * FE-02: every list request (view load, search) starts a new generation. The previous one is
   * aborted, and a response from an older generation is dropped, so a slow reply can never
   * overwrite newer state. loadMore joins the current generation.
   */
  let listSeq = 0
  let listController: AbortController | null = null
  const beginList = () => {
    listController?.abort()
    listController = new AbortController()
    loadingMore.value = false
    return { seq: ++listSeq, signal: listController.signal }
  }
  const isAborted = (e: unknown) => isAbortError(e) || !!(e as { aborted?: boolean } | null)?.aborted

  /**
   * Loads the first page of a view. `reset` blanks the list first (a different view);
   * otherwise the current list stays on screen until the response arrives.
   */
  const loadView = async (params: string, options: { reset?: boolean; onLoaded?: () => void } = {}) => {
    const { seq, signal } = beginList()
    if (options.reset) {
      todos.value = []
      nextCursor.value = null
      initialLoad.value = true
    }
    loading.value = true
    try {
      const response = await api.fetchTodos(params, undefined, signal)
      if (seq !== listSeq) return
      todos.value = response.data.map((t: Todo) => ({ ...t, editing: false }))
      nextCursor.value = cursorOf(response.next)
      loadError.value = null
      options.onLoaded?.()
    } catch (e) {
      // Aborted or superseded: the newer request owns the state. Not an error.
      if (seq !== listSeq || isAborted(e)) return
      // Keep whatever is on screen (FE-07); a 429 already showed its toast.
      loadError.value = errorMessage(e)
    } finally {
      if (seq === listSeq) {
        loading.value = false
        initialLoad.value = false
      }
    }
  }

  const fetchTrash = async () => {
    lastLoad = fetchTrash
    filterType.value = 'deleted'
    await loadView('deleted_only=true', { reset: true })
  }

  const fetchArchived = async () => {
    lastLoad = fetchArchived
    filterType.value = 'archived'
    await loadView('archived_only=true', { reset: true })
  }

  const fetchArchivedFolder = async (folderUuid: string) => {
    lastLoad = () => fetchArchivedFolder(folderUuid)
    filterType.value = 'archived'
    await loadView(`archived_only=true&folder=${folderUuid}`, { reset: true })
  }

  const archiveNote = async (id: string) => {
    const index = todos.value.findIndex((t) => t.uuid === id)
    const removed = index >= 0 ? todos.value.splice(index, 1)[0]! : null
    invalidateOtherCaches()
    try {
      await api.archiveNote(id)
    } catch {
      if (removed && index >= 0) todos.value.splice(index, 0, removed)
      throw new Error('archive failed')
    }
    // The backend keeps reminder_at on archived notes; they just must not notify.
    dismissReminder(id)
    return removed
  }

  /** `reinsert` is the note removed by an archive that is being undone. */
  const unarchiveNote = async (id: string, reinsert?: Todo) => {
    const index = todos.value.findIndex((t) => t.uuid === id)
    if (index !== -1) todos.value.splice(index, 1)
    invalidateOtherCaches()
    let restored: Todo | null = null
    try {
      const res = await api.unarchiveNote(id)
      restored = res?.data?.uuid ? { ...res.data, editing: false } : null
    } catch {
      if (reinsert) todos.value.unshift(reinsert)
      throw new Error('unarchive failed')
    }
    // Undo of an archive: put the note back in the open list.
    if (reinsert && filterType.value !== 'archived' && !todos.value.some((t) => t.uuid === id)) {
      todos.value.unshift(restored ?? { ...reinsert, is_archived: false, archived_by_folder: false })
      invalidateOtherCaches()
    }
    // The backend clears a reminder that passed while archived; a future one notifies again.
    if (restored) scheduleReminder(restored)
  }

  /** Local view of a folder archive: hide its notes and stop their reminders. */
  const markFolderArchived = (folderUuid: string) => {
    todos.value = todos.value.map((t) => {
      if (t.folder !== folderUuid || t.is_archived) return t
      dismissReminder(t.uuid)
      return { ...t, is_archived: true, archived_by_folder: true }
    })
    invalidateOtherCaches()
  }

  const loadTodos = async () => {
    lastLoad = loadTodos
    const key = cacheKey.value
    await loadView(filterParams.value, {
      onLoaded: () => {
        const pendingOrder = loadPendingOrder()
        if (pendingOrder?.every((uuid) => todos.value.some((t) => t.uuid === uuid))) {
          applyOrderToTodos(pendingOrder)
        } else {
          savePendingOrder(null)
        }
        cache.set(key, { todos: [...todos.value], cursor: nextCursor.value })
        syncLoadedReminders()
      },
    })
  }

  const refreshTodos = async () => {
    refreshing.value = true
    cache.delete(cacheKey.value)
    await loadTodos()
    refreshing.value = false
  }

  const loadMore = async () => {
    // Infinite scroll waits out a rate limit instead of hitting it again.
    if (!nextCursor.value || loadingMore.value || isRateLimited()) return
    const seq = listSeq
    const key = cacheKey.value
    const searching = !!preSearchSnapshot
    loadingMore.value = true
    try {
      const response = await api.fetchTodos(undefined, nextCursor.value, listController?.signal)
      // The view changed (or was reloaded) while this page was in flight: drop it.
      if (seq !== listSeq) return
      todos.value.push(...response.data.map((t: Todo) => ({ ...t, editing: false })))
      nextCursor.value = cursorOf(response.next)
      // Search pages are not a folder view; keep them out of the folder cache.
      if (!searching) cache.set(key, { todos: [...todos.value], cursor: nextCursor.value })
      else if (currentSearchKey) searchCache.update(currentSearchKey, { todos: [...todos.value], cursor: nextCursor.value })
    } catch {
      // The loaded pages stay; scrolling again retries. Aborts land here too and are ignored.
    } finally {
      if (seq === listSeq) loadingMore.value = false
    }
  }

  const changeFilter = async (type: (typeof filterOptions)[number]) => {
    if (filterType.value === type) return
    filterType.value = type
    const key = cacheKey.value
    const cached = cache.get(key)
    if (cached) {
      todos.value = [...cached.todos]
      nextCursor.value = cached.cursor
      return
    }
    await loadTodos()
  }

  const filteredTodos = computed(() => {
    return todos.value.filter((t) => {
      if (filterType.value === 'archived') return true
      if (t.is_archived && !searchIncludesArchived.value) return false
      if (t.deleted && filterType.value !== 'deleted') return false
      if (filterType.value === 'active' && t.completed) return false
      if (filterType.value === 'completed' && !t.completed) return false
      if (filterType.value === 'deleted' && !t.deleted) return false
      return true
    })
  })

  const {
    schedule: scheduleReminder,
    cancel: cancelReminder,
    syncAll: syncReminders,
    syncFromServer: syncRemindersFromServer,
  } = useReminders()

  /** Replaces a note in the list with a server copy, keeping its local editing state. */
  const replaceTodo = (updated: Todo) => {
    const index = todos.value.findIndex((t) => t.uuid === updated.uuid)
    if (index === -1) return
    todos.value[index] = { ...updated, editing: todos.value[index]!.editing ?? false }
    invalidateOtherCaches()
  }

  const reminderDismissListeners = new Set<(uuid: string) => void>()

  /** Lets the web reminder prompt close when a note's reminder is dismissed (archive, delete). */
  const onReminderDismissed = (listener: (uuid: string) => void) => {
    reminderDismissListeners.add(listener)
    return () => reminderDismissListeners.delete(listener)
  }

  const dismissReminder = (uuid: string) => {
    cancelReminder(uuid)?.catch(() => {})
    reminderDismissListeners.forEach((listener) => listener(uuid))
  }

  /** Native: reschedule every reminder from the server, e.g. after a folder (un)archive. */
  const resyncReminders = () => syncRemindersFromServer(advanceReminder)?.catch(() => {})

  const advancing = new Map<string, Promise<Todo | null>>()
  const advanceFailedAt = new Map<string, number>()
  const ADVANCE_RETRY_MS = 5 * 60 * 1000

  /**
   * Moves a recurring reminder to its next occurrence (server), updates the list and schedules it.
   * The server always advances at least one step, so this re-checks against the freshest copy and
   * dedupes concurrent calls. Failures back off for a few minutes instead of retrying on every poll.
   */
  const advanceReminder = (todo: Todo): Promise<Todo | null> => {
    const uuid = todo.uuid
    const inFlight = advancing.get(uuid)
    if (inFlight) return inFlight
    const now = Date.now()
    const current = todos.value.find((t) => t.uuid === uuid) ?? todo
    if (!needsAdvance(current, now)) return Promise.resolve(null)
    if (now - (advanceFailedAt.get(uuid) ?? 0) < ADVANCE_RETRY_MS) return Promise.resolve(null)
    const promise = api
      .advanceReminder(uuid)
      .then((res) => {
        const next = res?.data
        if (!next?.uuid) return null
        replaceTodo(next)
        scheduleReminder(next)
        return next
      })
      .catch(() => {
        advanceFailedAt.set(uuid, Date.now())
        return null
      })
      .finally(() => advancing.delete(uuid))
    advancing.set(uuid, promise)
    return promise
  }

  /**
   * Snoozes a reminder, then updates the list from the response so the overdue state clears and
   * the reminder re-fires after the snooze. `fallback` is used when the note is not in the list.
   */
  const snoozeTodo = async (uuid: string, snoozedUntil: string, fallback?: Todo): Promise<Todo | null> => {
    const res = await api.snoozeNote(uuid, snoozedUntil)
    const base = todos.value.find((t) => t.uuid === uuid) ?? fallback
    // Older backends answer { success: true }; fall back to the value we sent.
    const updated = res?.data?.uuid ? res.data : base ? { ...base, snoozed_until: snoozedUntil } : null
    if (!updated) return null
    replaceTodo(updated)
    await scheduleReminder(updated)
    return updated
  }

  /** Marks a note completed (never toggles back), even when it is not in the loaded list. */
  const completeTodo = async (todo: Pick<Todo, 'uuid'>) => {
    const current = todos.value.find((t) => t.uuid === todo.uuid)
    if (current) {
      if (!current.completed) await toggleTodoCompletion(current.uuid)
      return
    }
    await api.updateTodo(todo.uuid, { completed: true, reminder_at: null, snoozed_until: null, recurrence_rule: 'none' })
    await cancelReminder(todo.uuid)
  }

  let syncedFromServer = false

  /**
   * After a list load: the first time, sync every reminder from the server (app open);
   * afterwards only the loaded notes. The reminders folder without more pages is the full set.
   */
  const syncLoadedReminders = () => {
    if (!syncedFromServer) {
      syncedFromServer = true
      syncRemindersFromServer(advanceReminder)?.catch(() => {
        syncedFromServer = false
      })
      return
    }
    const full = filterParams.value === 'has_reminder=true' && !nextCursor.value
    syncReminders(todos.value, { full, advance: advanceReminder })?.catch(() => {})
  }

  const addTodo = async (todo: Partial<Todo> | FormData) => {
    const response = await api.createTodo(todo)
    const newTodo = { ...response.data, editing: false }
    if (!newTodo.pinned) {
      todos.value.forEach((t) => {
        if (t.pinned && !t.deleted && t.order_id) t.order_id++
      })
    }
    todos.value.unshift(newTodo)
    invalidateOtherCaches()
    if (newTodo.reminder_at) scheduleReminder(newTodo)
  }

  const isInTasksFolder = (todo: Todo) =>
    !!todo.folder && useFolderStore().folders.some((f) => f.uuid === todo.folder && f.is_default && f.name === 'tasks')

  const updateTodo = async (todoToSave: Todo, imageFile?: File, audioFile?: File) => {
    const index = todos.value.findIndex((t) => t.uuid === todoToSave.uuid)
    if (index === -1) return
    const previous = { ...todos.value[index]! }
    // Tasks: checking off every checklist item completes the note. Only on a body change, so
    // un-completing by hand sticks; unchecking an item leaves completion as it is.
    const updatedTodo =
      !todoToSave.completed && todoToSave.body !== previous.body && isInTasksFolder(todoToSave) && allTasksChecked(todoToSave.body)
        ? { ...todoToSave, completed: true, reminder_at: null, snoozed_until: null, recurrence_rule: 'none' as const }
        : todoToSave
    todos.value[index] = { ...updatedTodo, editing: false }
    try {
      const { title, body, completed, pinned, color, reminder_at, link_previews, audio } = updatedTodo
      const previous_reminder = previous.reminder_at
      // A recurrence without a reminder means nothing, so it is dropped with the reminder.
      const recurrence_rule = reminder_at ? (updatedTodo.recurrence_rule ?? 'none') : 'none'
      const completedChanged = completed !== previous.completed
      const reminderChanged = reminder_at !== previous_reminder
      const jsonPayload: Record<string, unknown> = {
        title,
        body,
        pinned,
        color,
        reminder_at: reminder_at ?? null,
        recurrence_rule,
        link_previews: link_previews ?? [],
      }
      // The backend clears the reminder whenever a PATCH sets completed=true, so only send it when it changes.
      if (completedChanged) jsonPayload.completed = completed
      if (reminderChanged) jsonPayload.snoozed_until = null
      if (audio === null) jsonPayload.audio = null
      let payload: Record<string, unknown> | FormData = jsonPayload
      if (imageFile || audioFile) {
        const fd = new FormData()
        fd.append('title', title)
        fd.append('body', body)
        if (completedChanged) fd.append('completed', String(completed))
        fd.append('pinned', String(pinned))
        fd.append('color', color)
        // An empty multipart value is read as null by DRF for nullable fields.
        fd.append('reminder_at', reminder_at ?? '')
        fd.append('recurrence_rule', recurrence_rule)
        if (reminderChanged) fd.append('snoozed_until', '')
        if (imageFile) fd.append('image', imageFile)
        if (audioFile) fd.append('audio', audioFile)
        if (link_previews?.length) fd.append('link_previews', JSON.stringify(link_previews))
        payload = fd
      }
      const response = await api.updateTodo(updatedTodo.uuid, payload)
      todos.value[index] = { ...response.data, editing: false }
      invalidateOtherCaches()
      if (response.data.reminder_at) scheduleReminder(response.data)
      else cancelReminder(updatedTodo.uuid)
    } catch {
      todos.value[index] = previous
      throw new Error('update failed')
    }
  }

  const toggleTodoCompletion = async (id: string) => {
    const todo = todos.value.find((t) => t.uuid === id)
    if (!todo) return
    const completing = !todo.completed
    const update = completing
      ? { ...todo, completed: true, reminder_at: null, snoozed_until: null, recurrence_rule: 'none' as const }
      : { ...todo, completed: false }
    await updateTodo(update)
  }

  const togglePin = async (id: string) => {
    const todo = todos.value.find((t) => t.uuid === id)
    if (todo) {
      await updateTodo({ ...todo, pinned: !todo.pinned })
    }
  }

  const bulkDeleteApply = (ids: string[]) => {
    const snapshot = [...todos.value]
    todos.value = todos.value
      .filter((t) => !(ids.includes(t.uuid) && t.deleted))
      .map((t) => (ids.includes(t.uuid) ? { ...t, deleted: true } : t))
    invalidateOtherCaches()
    return snapshot
  }
  const bulkDeleteCommit = async (ids: string[]) => {
    await api.bulkDelete(ids)
    ids.forEach(dismissReminder)
  }
  const bulkDeleteRollback = (snapshot: Todo[]) => {
    todos.value = snapshot
  }

  const bulkPinApply = (ids: string[], pinned: boolean) => {
    const snapshot = [...todos.value]
    todos.value = todos.value.map((t) => (ids.includes(t.uuid) ? { ...t, pinned } : t))
    invalidateOtherCaches()
    return snapshot
  }
  const bulkPinCommit = async (ids: string[], pinned: boolean) => {
    await api.bulkPin(ids, pinned)
  }
  const bulkPinRollback = (snapshot: Todo[]) => {
    todos.value = snapshot
  }

  const deleteTodoApply = (id: string, isPermanentDelete: boolean) => {
    const snapshot = [...todos.value]
    if (isPermanentDelete) {
      todos.value = todos.value.filter((t) => t.uuid !== id)
    } else {
      const index = todos.value.findIndex((t) => t.uuid === id)
      if (index !== -1) todos.value[index] = { ...todos.value[index]!, deleted: true }
    }
    invalidateOtherCaches()
    return snapshot
  }
  const deleteTodoCommit = async (id: string) => {
    await api.deleteTodo(id)
    dismissReminder(id)
  }
  const deleteTodoRollback = (snapshot: Todo[]) => {
    todos.value = snapshot
  }

  const restoreTodoApply = (id: string) => {
    const snapshot = [...todos.value]
    const index = todos.value.findIndex((t) => t.uuid === id)
    if (index !== -1) todos.value[index] = { ...todos.value[index]!, deleted: false }
    invalidateOtherCaches()
    return snapshot
  }
  const restoreTodoCommit = async (id: string) => {
    const response = await api.updateTodo(id, { deleted: false })
    const index = todos.value.findIndex((t) => t.uuid === id)
    if (index !== -1) todos.value[index] = { ...response.data, editing: false }
  }
  const restoreTodoRollback = (snapshot: Todo[]) => {
    todos.value = snapshot
  }

  const bulkRestoreApply = (ids: string[]) => {
    const snapshot = [...todos.value]
    todos.value = todos.value.map((t) => (ids.includes(t.uuid) ? { ...t, deleted: false } : t))
    invalidateOtherCaches()
    return snapshot
  }
  const bulkRestoreCommit = async (ids: string[]) => {
    await api.bulkRestore(ids)
  }
  const bulkRestoreRollback = (snapshot: Todo[]) => {
    todos.value = snapshot
  }

  const savePendingOrder = (order: string[] | null) => {
    pendingReorder.value = order
    if (import.meta.client) {
      if (order?.length) {
        globalThis.localStorage.setItem(pendingReorderKey, JSON.stringify(order))
      } else {
        globalThis.localStorage.removeItem(pendingReorderKey)
      }
    }
  }

  const loadPendingOrder = (): string[] | null => {
    if (!import.meta.client) return null
    const raw = globalThis.localStorage.getItem(pendingReorderKey)
    if (!raw) return null
    try {
      return JSON.parse(raw) as string[]
    } catch {
      return null
    }
  }

  const applyOrderToTodos = (order: string[]) => {
    const orderMap = new Map(order.map((uuid, index) => [uuid, index]))
    todos.value.sort((a, b) => {
      const ai = orderMap.has(a.uuid) ? orderMap.get(a.uuid)! : Infinity
      const bi = orderMap.has(b.uuid) ? orderMap.get(b.uuid)! : Infinity
      return ai - bi || 0
    })
  }

  const reorderTodosBySection = (_section: 'pinned' | 'unpinned', _movedUuids: string[]) => {
    const snapshot = [...todos.value]
    return snapshot
  }

  const bulkReorderCommit = async (uuid: string, newPosition: number, pinned: boolean) => {
    const response = await api.bulkReorder(uuid, newPosition, pinned)
    if (!response.success) throw new Error('bulk reorder failed')

    // Mirror backend logic: reorder within section, then reassign order_ids
    const active = todos.value.filter((t) => !t.deleted)
    const pinnedNotes = active.filter((t) => t.pinned).sort((a, b) => (b.order_id ?? 0) - (a.order_id ?? 0))
    const unpinnedNotes = active.filter((t) => !t.pinned).sort((a, b) => (b.order_id ?? 0) - (a.order_id ?? 0))

    const section = pinned ? pinnedNotes : unpinnedNotes
    const idx = section.findIndex((t) => t.uuid === uuid)
    if (idx >= 0) {
      const [moved] = section.splice(idx, 1)
      section.splice(Math.max(0, Math.min(newPosition - 1, section.length)), 0, moved!)
    }

    const combined = [...pinnedNotes, ...unpinnedNotes]
    combined.forEach((t, i) => {
      t.order_id = combined.length - i
    })

    savePendingOrder(null)
  }

  const reorderRollback = (snapshot: Todo[]) => {
    todos.value = snapshot
    savePendingOrder(null)
  }

  const clearTodos = () => {
    todos.value = []
    nextCursor.value = null
    initialLoad.value = true
  }

  let preSearchSnapshot: { todos: Todo[]; cursor: string | null; filter: typeof filterType.value; incomplete: boolean } | null = null
  // Archived results are only kept in the list while a search with include_archived is active.
  const searchIncludesArchived = ref(false)

  /** FE-10: recent search results, so retyping or reopening a query within 60 s costs no request. */
  const searchCache = createLru<{ todos: Todo[]; cursor: string | null }>({ max: 20, ttlMs: 60_000 })
  let currentSearchKey: string | null = null
  const searchKeyOf = (query: string, includeArchived: boolean) => `${query.trim().toLowerCase()}\u0000${includeArchived ? 1 : 0}`

  // Search is cross-folder (BR-17): never send `folder`; the backend excludes deleted notes and,
  // unless include_archived=true, archived notes. A newer search (or leaving search) aborts this one.
  const searchTodos = async (query: string, options: { includeArchived?: boolean } = {}) => {
    if (!preSearchSnapshot) {
      // A view load still in flight is aborted below; restoreFromSearch reloads that view.
      preSearchSnapshot = { todos: [...todos.value], cursor: nextCursor.value, filter: filterType.value, incomplete: loading.value }
    }
    const { seq, signal } = beginList()
    const key = searchKeyOf(query, !!options.includeArchived)
    currentSearchKey = key
    const cached = searchCache.get(key)
    if (cached) {
      searchIncludesArchived.value = !!options.includeArchived
      todos.value = cached.todos.map((t) => ({ ...t }))
      nextCursor.value = cached.cursor
      loading.value = false
      initialLoad.value = false
      gridVersion.value++
      return
    }
    loading.value = true
    try {
      const params = new URLSearchParams({ search: query })
      if (options.includeArchived) params.set('include_archived', 'true')
      const response = await api.fetchTodos(params.toString(), undefined, signal)
      if (seq !== listSeq) return
      searchIncludesArchived.value = !!options.includeArchived
      todos.value = response.data.map((t: Todo) => ({ ...t, editing: false }))
      nextCursor.value = cursorOf(response.next)
      searchCache.set(key, { todos: [...todos.value], cursor: nextCursor.value })
    } catch {
      // Aborted, superseded, or failed (a 429 shows its own toast): keep the current results.
    } finally {
      if (seq === listSeq) {
        loading.value = false
        initialLoad.value = false
        gridVersion.value++
      }
    }
  }

  const restoreFromSearch = () => {
    // Cancels an in-flight search so its response cannot replace the restored list.
    beginList()
    currentSearchKey = null
    searchIncludesArchived.value = false
    if (preSearchSnapshot) {
      const { incomplete } = preSearchSnapshot
      todos.value = preSearchSnapshot.todos
      nextCursor.value = preSearchSnapshot.cursor
      filterType.value = preSearchSnapshot.filter
      preSearchSnapshot = null
      loading.value = false
      gridVersion.value++
      if (incomplete) void lastLoad()
    }
  }

  // Move a note to another folder (PATCH {folder}). Optimistic: the note leaves the current
  // folder-filtered list but stays in cross-folder views (reminders, search). Rolls back on error.
  // `reinsert` is the note's current state (including its current folder) when it is no longer
  // in the list, e.g. undo of a move out of this view.
  const moveTodo = async (uuid: string, folderUuid: string, reinsert?: Todo) => {
    const folderStore = useFolderStore()
    const index = todos.value.findIndex((t) => t.uuid === uuid)
    const inList = index !== -1
    const source = inList ? todos.value[index]! : reinsert
    if (!source) return
    const previous = { ...source, editing: false }
    const fromFolder = previous.folder
    if (fromFolder === folderUuid) return

    const active = folderStore.activeFolder
    const searching = !!preSearchSnapshot
    const isCrossFolderView = !active || (active.is_default && active.name === 'reminders')
    const showsTarget = searching || isCrossFolderView || active?.uuid === folderUuid
    const snapshotIndex =
      inList && searching && !isCrossFolderView ? preSearchSnapshot!.todos.findIndex((t) => t.uuid === uuid) : -1
    const snapshotTodo = snapshotIndex !== -1 ? preSearchSnapshot!.todos[snapshotIndex]! : null

    const adjustCounts = (from: string | null, to: string | null) => {
      if (previous.deleted || previous.is_archived) return
      const src = folderStore.folders.find((f) => f.uuid === from)
      const dst = folderStore.folders.find((f) => f.uuid === to)
      if (src) src.note_count = Math.max(0, (src.note_count ?? 0) - 1)
      if (dst) dst.note_count = (dst.note_count ?? 0) + 1
    }
    const invalidate = () => {
      // During search the visible list is search results, so don't write it into a folder cache.
      if (searching) cache.clear()
      else invalidateOtherCaches()
    }

    if (inList) {
      if (showsTarget) todos.value[index] = { ...previous, folder: folderUuid }
      else todos.value.splice(index, 1)
    } else if (showsTarget) {
      todos.value.unshift({ ...previous, folder: folderUuid })
    }
    if (snapshotTodo) preSearchSnapshot!.todos.splice(snapshotIndex, 1)
    adjustCounts(fromFolder, folderUuid)
    invalidate()

    try {
      const response = await api.updateTodo(uuid, { folder: folderUuid })
      const updated = response?.data
      if (showsTarget && updated?.uuid) {
        const i = todos.value.findIndex((t) => t.uuid === uuid)
        if (i !== -1) todos.value[i] = { ...updated, editing: false }
      }
      invalidate()
    } catch {
      const i = todos.value.findIndex((t) => t.uuid === uuid)
      if (inList) {
        if (i !== -1) todos.value[i] = previous
        else todos.value.splice(Math.min(index, todos.value.length), 0, previous)
      } else if (i !== -1) {
        todos.value.splice(i, 1)
      }
      if (snapshotTodo && preSearchSnapshot && !preSearchSnapshot.todos.some((t) => t.uuid === uuid)) {
        preSearchSnapshot.todos.splice(Math.min(snapshotIndex, preSearchSnapshot.todos.length), 0, snapshotTodo)
      }
      adjustCounts(folderUuid, fromFolder)
      invalidate()
      throw new Error('move failed')
    }
  }

  const invalidateOtherCaches = () => {
    // Any write can change which notes match a query; cached search results are cheap to drop.
    searchCache.clear()
    for (const key of cache.keys()) {
      if (key !== cacheKey.value) cache.delete(key)
    }
    cache.set(cacheKey.value, { todos: [...todos.value], cursor: nextCursor.value })
  }

  const pinnedTodos = computed(() => filteredTodos.value.filter((t) => t.pinned).sort((a, b) => (b.order_id ?? 0) - (a.order_id ?? 0)))
  const unpinnedTodos = computed(() => filteredTodos.value.filter((t) => !t.pinned).sort((a, b) => (b.order_id ?? 0) - (a.order_id ?? 0)))

  const setFilterType = (type: typeof filterType.value) => {
    filterType.value = type
  }

  return {
    todos,
    loading,
    initialLoad,
    loadingMore,
    loadError,
    retryLoad,
    hasMore,
    filteredTodos,
    pinnedTodos,
    unpinnedTodos,
    filterType,
    filterOptions,
    loadTodos,
    fetchTrash,
    fetchArchived,
    fetchArchivedFolder,
    loadMore,
    changeFilter,
    refreshTodos,
    refreshing,
    gridVersion,
    addTodo,
    updateTodo,
    toggleTodoCompletion,
    completeTodo,
    advanceReminder,
    snoozeTodo,
    togglePin,
    archiveNote,
    unarchiveNote,
    markFolderArchived,
    onReminderDismissed,
    resyncReminders,
    bulkDelete: bulkDeleteApply,
    bulkDeleteCommit,
    bulkDeleteRollback,
    bulkPin: bulkPinApply,
    bulkPinCommit,
    bulkPinRollback,
    deleteTodo: deleteTodoApply,
    deleteTodoCommit,
    deleteTodoRollback,
    restoreTodo: restoreTodoApply,
    restoreTodoCommit,
    restoreTodoRollback,
    bulkRestore: bulkRestoreApply,
    bulkRestoreCommit,
    bulkRestoreRollback,
    reorderTodosBySection,
    bulkReorderCommit,
    reorderRollback,
    clearTodos,
    searchTodos,
    restoreFromSearch,
    moveTodo,
    setFilterType,
  }
})
