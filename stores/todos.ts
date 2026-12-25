import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Todo } from '../types'
import type { LinkPreview } from '../types/todo'
import { needsAdvance } from '../utils/reminders'
import { allTasksChecked } from '../utils/checklist'
import { isRateLimited, rateLimitMessage, rateLimitRemaining } from '../composables/useRateLimit'
import { createViewCache, isArchiveView, listParamsFor, viewFolder } from '../utils/viewCache'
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

  /** FE-03: stale-while-revalidate cache of note lists, one entry per view key (the list query). */
  const viewCache = createViewCache()
  /** List query of the view on screen; null before the first load. */
  const currentKey = ref<string | null>(null)

  const hasMore = computed(() => !!nextCursor.value)

  const filterParams = computed(() => listParamsFor(useFolderStore().activeFolder, filterType.value))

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

  let inflight: { key: string; seq: number; promise: Promise<void> } | null = null

  /** Same notes in the same order with the same versions: the pages after page 1 are still valid. */
  const samePage = (page: Todo[], list: Todo[]) =>
    list.length >= page.length && page.every((t, i) => list[i]?.uuid === t.uuid && list[i]?.updated_at === t.updated_at)

  /**
   * Shows a view and revalidates it (stale-while-revalidate, FE-03):
   * - a cached view renders at once; it is refetched only when stale, older than 30 s, or `force`;
   * - an uncached view shows the first-load spinner;
   * - a request for the same view already in flight is joined, not repeated;
   * - while rate limited nothing is sent and the list on screen stays (FE-07);
   * - on failure the list on screen stays and loadError is set.
   */
  const loadView = (params: string, options: { force?: boolean; onLoaded?: () => void } = {}): Promise<void> => {
    const switching = currentKey.value !== params
    currentKey.value = params
    const cached = viewCache.entry(params)
    if (switching) {
      loadError.value = null
      if (cached) {
        todos.value = cached.value.todos.map((t) => ({ ...t, editing: false }))
        nextCursor.value = cached.value.cursor
        initialLoad.value = false
        gridVersion.value++
      } else {
        todos.value = []
        nextCursor.value = null
        initialLoad.value = true
      }
    }
    if (inflight && inflight.key === params && inflight.seq === listSeq && !options.force) return inflight.promise
    if ((!options.force && viewCache.isFresh(params)) || isRateLimited()) {
      if (switching || inflight) beginList()
      loading.value = false
      initialLoad.value = false
      if (!cached && isRateLimited()) loadError.value = rateLimitMessage(rateLimitRemaining())
      return Promise.resolve()
    }

    const { seq, signal } = beginList()
    loading.value = true
    const promise = (async () => {
      try {
        const response = await api.fetchTodos(params, undefined, signal)
        if (seq !== listSeq) return
        const page = response.data.map((t: Todo) => ({ ...t, editing: false }))
        // Further pages already loaded (the user scrolled): replace page 1 with the fresh copy and
        // keep the rest, minus anything that moved into page 1. Dropping them would shrink the
        // page under the user and jump the scroll. The existing cursor still continues the list.
        if (!switching && todos.value.length > page.length) {
          const fresh = new Set(page.map((t) => t.uuid))
          const rest = todos.value.slice(page.length).filter((t) => !fresh.has(t.uuid))
          // Notes pushed off page 1 (e.g. by notes added on another device) stay visible: the
          // cursor continues after the old last note, so they would never be fetched again.
          const pushedDown = todos.value.slice(0, page.length).filter((t) => !fresh.has(t.uuid))
          todos.value = [...page, ...pushedDown, ...rest]
        } else if (samePage(page, todos.value) && todos.value.length > page.length) {
          todos.value = [...page, ...todos.value.slice(page.length)]
        } else {
          todos.value = page
          nextCursor.value = cursorOf(response.next)
        }
        loadError.value = null
        options.onLoaded?.()
        viewCache.store(params, todos.value, nextCursor.value)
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
        if (inflight?.seq === seq) inflight = null
      }
    })()
    inflight = { key: params, seq, promise }
    return promise
  }

  const fetchTrash = async () => {
    lastLoad = fetchTrash
    filterType.value = 'deleted'
    await loadView('deleted_only=true')
  }

  const fetchArchived = async () => {
    lastLoad = fetchArchived
    filterType.value = 'archived'
    await loadView('archived_only=true')
  }

  const fetchArchivedFolder = async (folderUuid: string) => {
    lastLoad = () => fetchArchivedFolder(folderUuid)
    filterType.value = 'archived'
    await loadView(`archived_only=true&folder=${folderUuid}`)
  }

  const archiveNote = async (id: string) => {
    const index = todos.value.findIndex((t) => t.uuid === id)
    const removed = index >= 0 ? todos.value.splice(index, 1)[0]! : null
    commitView()
    try {
      await api.archiveNote(id)
    } catch {
      if (removed && index >= 0) todos.value.splice(index, 0, removed)
      commitView()
      throw new Error('archive failed')
    }
    const archived = removed ? { ...removed, is_archived: true } : null
    afterWrite([{ uuid: id, note: archived }])
    if (!archived) viewCache.markStaleWhere(isArchiveView, screenKey())
    moveCounts(removed, archived)
    // The backend keeps reminder_at on archived notes; they just must not notify.
    dismissReminder(id)
    return removed
  }

  /** `reinsert` is the note removed by an archive that is being undone. */
  const unarchiveNote = async (id: string, reinsert?: Todo) => {
    const index = todos.value.findIndex((t) => t.uuid === id)
    const before = index !== -1 ? todos.value.splice(index, 1)[0]! : (reinsert ?? null)
    commitView()
    let restored: Todo | null = null
    try {
      const res = await api.unarchiveNote(id)
      restored = res?.data?.uuid ? { ...res.data, editing: false } : null
    } catch {
      if (reinsert) todos.value.unshift(reinsert)
      commitView()
      throw new Error('unarchive failed')
    }
    // Undo of an archive: put the note back in the open list.
    if (reinsert && filterType.value !== 'archived' && !todos.value.some((t) => t.uuid === id)) {
      todos.value.unshift(restored ?? { ...reinsert, is_archived: false, archived_by_folder: false })
    }
    const unarchived = restored ?? (before ? { ...before, is_archived: false, archived_by_folder: false } : null)
    afterWrite([{ uuid: id, note: unarchived }])
    if (before) moveCounts({ ...before, is_archived: true }, unarchived)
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
    commitView()
    // Its folder views go; its notes leave cross-folder views (all notes, reminders, search).
    viewCache.dropWhere(
      (k) => viewFolder(k) === folderUuid && !isArchiveView(k),
      (t) => t.folder === folderUuid && !t.is_archived,
      screenKey(),
    )
    viewCache.markStaleWhere(isArchiveView, screenKey())
    searchCache.clear()
    useFolderStore().revalidateSoon?.()
  }

  /** After a notes view loads: re-apply a reorder that has not reached the server, sync reminders. */
  const onNotesLoaded = () => {
    const pendingOrder = loadPendingOrder()
    if (pendingOrder?.every((uuid) => todos.value.some((t) => t.uuid === uuid))) {
      applyOrderToTodos(pendingOrder)
    } else {
      savePendingOrder(null)
    }
    syncLoadedReminders()
  }

  /** Shows the active folder's notes; `force` refetches even when the cached copy is fresh. */
  const loadTodos = async (options: { force?: boolean } = {}) => {
    lastLoad = () => loadTodos()
    await loadView(filterParams.value, { force: options.force, onLoaded: onNotesLoaded })
  }

  /**
   * FE-05: boot starts the first notes page in parallel with the profile and folders, using the
   * folder resolved from the last session (plugins/boot.client.ts). The notes page then joins this
   * request (same view key) instead of waiting for folders and sending its own.
   */
  const prefetchNotes = (params: string) => {
    lastLoad = () => loadTodos()
    return loadView(params, { onLoaded: onNotesLoaded })
  }

  /** Pull-to-refresh: always refetches. */
  const refreshTodos = async () => {
    refreshing.value = true
    try {
      await loadTodos({ force: true })
    } finally {
      refreshing.value = false
    }
  }

  /** Resume / tab visible: revalidates the view on screen when it is older than 30 s. Not during search. */
  const revalidate = async () => {
    if (preSearchSnapshot || currentKey.value === null) return
    await lastLoad()
  }

  const loadMore = async () => {
    // Infinite scroll waits out a rate limit instead of hitting it again.
    if (!nextCursor.value || loadingMore.value || isRateLimited()) return
    const seq = listSeq
    const key = currentKey.value
    const searching = !!preSearchSnapshot
    loadingMore.value = true
    try {
      const response = await api.fetchTodos(undefined, nextCursor.value, listController?.signal)
      // The view changed (or was reloaded) while this page was in flight: drop it.
      if (seq !== listSeq) return
      todos.value.push(...response.data.map((t: Todo) => ({ ...t, editing: false })))
      nextCursor.value = cursorOf(response.next)
      // Search pages are not a folder view; keep them out of the view cache.
      if (!searching && key !== null) viewCache.commit(key, todos.value, nextCursor.value)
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
    if (index !== -1) todos.value[index] = { ...updated, editing: todos.value[index]!.editing ?? false }
    // Cached views are updated even when the note is not on screen (e.g. reminders in another folder).
    afterWrite([{ uuid: updated.uuid, note: updated }])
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

  /**
   * Native: reschedule every reminder from the server. Forced by default (folder archive/unarchive
   * moves many reminders); resume passes force: false so it only runs when the 6 h window passed.
   */
  const resyncReminders = (options: { force?: boolean } = { force: true }) =>
    syncRemindersFromServer(advanceReminder, options)?.catch(() => false)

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
    const res = await api.updateTodo(todo.uuid, { completed: true, reminder_at: null, snoozed_until: null, recurrence_rule: 'none' })
    if (res?.data?.uuid) afterWrite([{ uuid: todo.uuid, note: res.data }])
    else viewCache.patch(todo.uuid, { completed: true, reminder_at: null, snoozed_until: null, recurrence_rule: 'none' })
    await cancelReminder(todo.uuid)
  }

  let syncedFromServer = false

  /**
   * After a list load: on app open, a full sync from the server when the last one is older than 6 h
   * (FE-11); otherwise only the loaded notes. The reminders folder without more pages is the full set.
   */
  const syncLoadedReminders = () => {
    const syncLoaded = () => {
      const full = filterParams.value === 'has_reminder=true' && !nextCursor.value
      syncReminders(todos.value, { full, advance: advanceReminder })?.catch(() => {})
    }
    if (!syncedFromServer) {
      syncedFromServer = true
      Promise.resolve(syncRemindersFromServer(advanceReminder))
        .then((ran) => {
          if (!ran) syncLoaded()
        })
        .catch(() => {
          syncedFromServer = false
        })
      return
    }
    syncLoaded()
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
    afterWrite([{ uuid: newTodo.uuid, note: newTodo, created: true }])
    moveCounts(null, newTodo)
    if (newTodo.reminder_at) scheduleReminder(newTodo)
    return newTodo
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
      // Find it again: the list may have changed (another view) while the request was in flight.
      const i = todos.value.findIndex((t) => t.uuid === updatedTodo.uuid)
      if (i !== -1) todos.value[i] = { ...response.data, editing: false }
      afterWrite([{ uuid: updatedTodo.uuid, note: response.data }])
      if (response.data.reminder_at) scheduleReminder(response.data)
      else cancelReminder(updatedTodo.uuid)
    } catch {
      const i = todos.value.findIndex((t) => t.uuid === updatedTodo.uuid)
      if (i !== -1) todos.value[i] = previous
      throw new Error('update failed')
    }
  }

  /**
   * FE-13: optimistic PATCH of just the changed fields (e.g. `{ pinned }`), so a toggle uploads a few
   * bytes and cannot overwrite an edit made on another device. Rolls back on failure.
   */
  const patchTodo = async (id: string, patch: Partial<Todo>) => {
    const index = todos.value.findIndex((t) => t.uuid === id)
    if (index === -1) return
    const previous = { ...todos.value[index]! }
    todos.value[index] = { ...previous, ...patch, editing: false }
    try {
      const response = await api.updateTodo(id, patch)
      const saved = response?.data?.uuid ? response.data : { ...previous, ...patch }
      const i = todos.value.findIndex((t) => t.uuid === id)
      if (i !== -1) todos.value[i] = { ...saved, editing: false }
      afterWrite([{ uuid: id, note: saved }])
      if (saved.reminder_at) scheduleReminder(saved)
      else cancelReminder(id)
    } catch {
      const i = todos.value.findIndex((t) => t.uuid === id)
      if (i !== -1) todos.value[i] = previous
      throw new Error('update failed')
    }
  }

  const toggleTodoCompletion = async (id: string) => {
    const todo = todos.value.find((t) => t.uuid === id)
    if (!todo) return
    // Completing also ends the reminder and its recurrence (the backend clears them too).
    const patch: Partial<Todo> = !todo.completed
      ? { completed: true, reminder_at: null, snoozed_until: null, recurrence_rule: 'none' }
      : { completed: false }
    await patchTodo(id, patch)
  }

  const togglePin = async (id: string) => {
    const todo = todos.value.find((t) => t.uuid === id)
    if (todo) await patchTodo(id, { pinned: !todo.pinned })
  }

  /**
   * FE-12: link previews fetched after the save are stored with a PATCH of `link_previews` only.
   * Works for notes that are not on screen any more (cached views follow through afterWrite).
   */
  const setLinkPreviews = async (id: string, linkPreviews: LinkPreview[]) => {
    const response = await api.updateTodo(id, { link_previews: linkPreviews })
    const saved = response?.data?.uuid ? response.data : null
    const i = todos.value.findIndex((t) => t.uuid === id)
    if (i !== -1) todos.value[i] = { ...(saved ?? { ...todos.value[i]!, link_previews: linkPreviews }), editing: todos.value[i]!.editing ?? false }
    if (saved) afterWrite([{ uuid: id, note: saved }])
    else viewCache.patch(id, { link_previews: linkPreviews })
  }

  /**
   * Optimistic change of the listed notes on screen. `transform` returns the new note, or null when
   * it is gone for good. Cached views and counts follow at once; the returned snapshot is the undo.
   */
  const applyToNotes = (ids: string[], transform: (t: Todo) => Todo | null) => {
    const snapshot = [...todos.value]
    const changes: NoteChange[] = []
    const next: Todo[] = []
    for (const t of todos.value) {
      if (!ids.includes(t.uuid)) {
        next.push(t)
        continue
      }
      const updated = transform(t)
      changes.push({ uuid: t.uuid, note: updated })
      moveCounts(t, updated)
      if (updated) next.push(updated)
    }
    todos.value = next
    afterWrite(changes)
    return snapshot
  }
  const rollbackTo = (snapshot: Todo[]) => {
    todos.value = snapshot
    afterRollback()
  }

  const bulkDeleteApply = (ids: string[]) => applyToNotes(ids, (t) => (t.deleted ? null : { ...t, deleted: true }))
  const bulkDeleteCommit = async (ids: string[]) => {
    await api.bulkDelete(ids)
    ids.forEach(dismissReminder)
  }
  const bulkDeleteRollback = rollbackTo

  const bulkPinApply = (ids: string[], pinned: boolean) => applyToNotes(ids, (t) => ({ ...t, pinned }))
  const bulkPinCommit = async (ids: string[], pinned: boolean) => {
    await api.bulkPin(ids, pinned)
  }
  const bulkPinRollback = rollbackTo

  const deleteTodoApply = (id: string, isPermanentDelete: boolean) =>
    applyToNotes([id], (t) => (isPermanentDelete ? null : { ...t, deleted: true }))
  const deleteTodoCommit = async (id: string) => {
    await api.deleteTodo(id)
    dismissReminder(id)
  }
  const deleteTodoRollback = rollbackTo

  const restoreTodoApply = (id: string) => applyToNotes([id], (t) => ({ ...t, deleted: false }))
  const restoreTodoCommit = async (id: string) => {
    const response = await api.updateTodo(id, { deleted: false })
    const index = todos.value.findIndex((t) => t.uuid === id)
    if (index !== -1) todos.value[index] = { ...response.data, editing: false }
    if (response?.data?.uuid) afterWrite([{ uuid: id, note: response.data }])
  }
  const restoreTodoRollback = rollbackTo

  const bulkRestoreApply = (ids: string[]) => applyToNotes(ids, (t) => ({ ...t, deleted: false }))
  const bulkRestoreCommit = async (ids: string[]) => {
    await api.bulkRestore(ids)
  }
  const bulkRestoreRollback = rollbackTo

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
    // Reorder is in place for this view; cross-folder views order these notes differently.
    commitView()
    searchCache.clear()
    viewCache.markStaleWhere((k) => viewFolder(k) === null, screenKey())
  }

  const reorderRollback = (snapshot: Todo[]) => {
    todos.value = snapshot
    savePendingOrder(null)
    commitView()
  }

  /** Blanks the list on screen (leaving trash/archive). Cached views stay for the next visit. */
  const clearTodos = () => {
    todos.value = []
    nextCursor.value = null
    initialLoad.value = true
    currentKey.value = null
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
      // The cached view got every edit made during the search; the snapshot did not.
      const cached = currentKey.value !== null ? viewCache.entry(currentKey.value) : undefined
      todos.value = cached ? cached.value.todos.map((t) => ({ ...t, editing: false })) : preSearchSnapshot.todos
      nextCursor.value = cached ? cached.value.cursor : preSearchSnapshot.cursor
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

    if (inList) {
      if (showsTarget) todos.value[index] = { ...previous, folder: folderUuid }
      else todos.value.splice(index, 1)
    } else if (showsTarget) {
      todos.value.unshift({ ...previous, folder: folderUuid })
    }
    if (snapshotTodo) preSearchSnapshot!.todos.splice(snapshotIndex, 1)
    adjustCounts(fromFolder, folderUuid)
    commitView()

    try {
      const response = await api.updateTodo(uuid, { folder: folderUuid })
      const updated = response?.data
      if (showsTarget && updated?.uuid) {
        const i = todos.value.findIndex((t) => t.uuid === uuid)
        if (i !== -1) todos.value[i] = { ...updated, editing: false }
      }
      // Source view loses it, a cached target view is marked stale (position unknown).
      afterWrite([{ uuid, note: updated?.uuid ? updated : { ...previous, folder: folderUuid } }])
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
      commitView()
      throw new Error('move failed')
    }
  }

  /** The cached view the store edits directly (the one on screen), or null while search results show. */
  const screenKey = () => (preSearchSnapshot ? null : currentKey.value)

  /** Saves local edits of the view on screen into its cache entry (keeps its age). */
  const commitView = () => {
    const key = screenKey()
    if (key !== null) viewCache.commit(key, todos.value, nextCursor.value)
  }

  type NoteChange = { uuid: string; note: Todo | null; created?: boolean }

  /**
   * After a write: keep every cached view correct in place (frontend-requests.md §3) instead of
   * dropping them, and drop cached searches. `note: null` means the note is gone (permanent delete).
   */
  const afterWrite = (changes: NoteChange[]) => {
    searchCache.clear()
    commitView()
    for (const c of changes) viewCache.propagate(c.uuid, c.note, { skip: screenKey(), created: c.created })
  }

  /** Rollback of an optimistic change whose exact inverse is unknown: refetch other views on next visit. */
  const afterRollback = () => {
    searchCache.clear()
    commitView()
    viewCache.markAllStale(screenKey())
    useFolderStore().revalidateSoon?.()
  }

  /** FE-14: keep sidebar counts right locally; the debounced folder revalidation corrects drift. */
  const shiftCount = (note: Todo | null | undefined, delta: number) => {
    if (!note) return
    const folderStore = useFolderStore()
    if (note.deleted) {
      if (typeof folderStore.trashCount === 'number') folderStore.trashCount = Math.max(0, folderStore.trashCount + delta)
    } else if (note.is_archived) {
      if (typeof folderStore.archiveCount === 'number') folderStore.archiveCount = Math.max(0, folderStore.archiveCount + delta)
    } else {
      const folder = folderStore.folders.find((f) => f.uuid === note.folder)
      if (folder) folder.note_count = Math.max(0, (folder.note_count ?? 0) + delta)
    }
  }
  const bucketOf = (note: Todo | null | undefined) =>
    !note ? null : note.deleted ? 'trash' : note.is_archived ? 'archive' : `folder:${note.folder}`
  /** Moves a note between count buckets; a real move also schedules one folder revalidation per burst. */
  const moveCounts = (from: Todo | null | undefined, to: Todo | null | undefined) => {
    if (bucketOf(from) === bucketOf(to)) return
    shiftCount(from, -1)
    shiftCount(to, 1)
    useFolderStore().revalidateSoon?.()
  }

  /** Empty trash succeeded: drop deleted notes locally. */
  const emptyTrashLocal = () => {
    todos.value = todos.value.filter((t) => !t.deleted)
    viewCache.delete('deleted_only=true')
    const folderStore = useFolderStore()
    if (typeof folderStore.trashCount === 'number') folderStore.trashCount = 0
    afterWrite([])
  }

  /** A folder was deleted or unarchived: its notes moved in ways only the server knows. */
  const forgetFolder = (folderUuid: string) => {
    viewCache.dropWhere((k) => viewFolder(k) === folderUuid, (t) => t.folder === folderUuid, screenKey())
    viewCache.markAllStale(screenKey())
    searchCache.clear()
  }

  /** Logout / account cleared: nothing cached may survive into the next session. */
  const resetCaches = () => {
    beginList()
    viewCache.clear()
    searchCache.clear()
    currentKey.value = null
    preSearchSnapshot = null
    currentSearchKey = null
    lastLoad = () => Promise.resolve()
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
    revalidate,
    prefetchNotes,
    emptyTrashLocal,
    forgetFolder,
    resetCaches,
    refreshing,
    gridVersion,
    addTodo,
    updateTodo,
    toggleTodoCompletion,
    completeTodo,
    advanceReminder,
    snoozeTodo,
    togglePin,
    patchTodo,
    setLinkPreviews,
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
