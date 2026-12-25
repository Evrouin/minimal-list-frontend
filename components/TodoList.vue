<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Todo } from '@/types'
import type { Folder } from '@/types/folder'
import { useTodoStore } from '~/stores/todos'
import { useFolderStore } from '~/stores/folders'
import { useBackHandler } from '~/composables/useBackHandler'
import { storeToRefs } from 'pinia'

const { tap } = useHaptics()

const todoStore = useTodoStore()
const noteColors = useNoteColors()
const folderStore = useFolderStore()
const { filteredTodos, loading } = storeToRefs(todoStore)

const isRemindersFolder = computed(() => folderStore.activeFolder?.name === 'reminders')
const isTasksFolder = computed(() => folderStore.activeFolder?.name === 'tasks')


watch(
  () => todoStore.filterType,
  () => {
    exitMultiSelect()
    remountGrids()
  },
)

const { isSearching, searchQuery, includeArchived, refresh: refreshSearch } = useSearch()

// Search is cross-folder, so derive per-card context from the note's own folder.
const tasksFolderUuid = computed(() => folderStore.defaultFolders.find((f) => f.name === 'tasks')?.uuid)
const isTaskCard = (todo: Todo) => (isSearching.value ? !!todo.folder && todo.folder === tasksFolderUuid.value : isTasksFolder.value)
const folderNameOf = (todo: Todo) =>
  isSearching.value ? [...folderStore.folders, ...folderStore.archivedFolders].find((f) => f?.uuid === todo.folder)?.name : undefined

watch(() => todoStore.gridVersion, () => {
  gridKey.value++
})

type EmptyState = { title: string; hint: string; action?: string }
const emptyState = computed<EmptyState>(() => {
  if (isSearching.value) {
    return {
      title: `no notes match "${searchQuery.value}"`,
      hint: includeArchived.value ? 'try another word.' : 'try another word, or include archived notes.',
    }
  }
  if (todoStore.filterType === 'deleted') return { title: 'trash is empty', hint: 'deleted notes stay here until you empty the trash.' }
  if (todoStore.filterType === 'archived') return { title: 'nothing archived', hint: 'archive a note to keep it out of your folders without deleting it.' }
  if (isRemindersFolder.value) return { title: 'no reminders', hint: 'set a reminder from the bell in any note.', action: 'new note' }
  if (isTasksFolder.value) return { title: 'no tasks', hint: 'notes here get a done button.', action: 'new task' }
  const folder = folderStore.activeFolder
  if (folder && !folder.is_default) return { title: 'this folder is empty', hint: 'add a note, or move notes here from another folder.', action: 'new note' }
  return { title: 'no notes yet', hint: 'write your first note.', action: 'new note' }
})

// M-28: show the first-load spinner only when loading takes longer than 250ms.
const showSpinner = ref(false)
let spinnerTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () => loading.value && todoStore.initialLoad,
  (waiting) => {
    if (spinnerTimer) clearTimeout(spinnerTimer)
    spinnerTimer = null
    if (waiting) spinnerTimer = setTimeout(() => (showSpinner.value = true), 250)
    else showSpinner.value = false
  },
  { immediate: true },
)
// M-27: background refreshes show a thin bar instead of dimming the grid.
const refreshingInBackground = computed(() => loading.value && !todoStore.initialLoad)

const deletedSections = computed(() => {
  if (todoStore.filterType !== 'deleted' && todoStore.filterType !== 'archived') return []
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const msDay = 86400000
  const buckets: { label: string; todos: Todo[] }[] = [
    { label: 'today', todos: [] },
    { label: 'yesterday', todos: [] },
    { label: 'this week', todos: [] },
    { label: 'last week', todos: [] },
    { label: 'this month', todos: [] },
    { label: 'older', todos: [] },
  ]
  for (const t of filteredTodos.value) {
    const d = new Date(t.updated_at ?? 0).getTime()
    const diff = startOfToday.getTime() - d
    if (diff < 0) buckets[0]!.todos.push(t)
    else if (diff < msDay) buckets[1]!.todos.push(t)
    else if (diff < 6 * msDay) buckets[2]!.todos.push(t)
    else if (diff < 13 * msDay) buckets[3]!.todos.push(t)
    else if (diff < 29 * msDay) buckets[4]!.todos.push(t)
    else buckets[5]!.todos.push(t)
  }
  return buckets.filter((b) => b.todos.length > 0)
})

const hideCompleted = ref(false)
const visibleTodos = computed(() =>
  hideCompleted.value && !isSearching.value ? filteredTodos.value.filter((t) => !t.completed) : filteredTodos.value,
)
const completedCount = computed(() => filteredTodos.value.filter((t) => t.completed).length)
// Tasks: open tasks first, completed ones at the end of each section (M-31).
const sortTasks = computed(() => isTasksFolder.value && !isSearching.value)
const bySection = (a: Todo, b: Todo) =>
  (sortTasks.value ? Number(a.completed) - Number(b.completed) : 0) || (b.order_id ?? 0) - (a.order_id ?? 0)
const visiblePinned = computed(() => visibleTodos.value.filter((t) => t.pinned).sort(bySection))
const visibleUnpinned = computed(() => visibleTodos.value.filter((t) => !t.pinned).sort(bySection))
type GridRef = { containerRef?: HTMLElement; initGrid?: () => void; refreshLayout?: () => void; ready?: boolean }
const pinnedListRef = ref<GridRef | null>(null)
const unpinnedListRef = ref<GridRef | null>(null)
const isDragging = ref(false)
const gridKey = ref(0)
const showDeleteDialog = ref(false)
const todoToDelete = ref<Todo | null>(null)

// --- Note editor (create + edit) ---

const route = useRoute()
const editorOpen = ref(false)
const editorNote = ref<Todo | null>(null)
const noteEditorRef = ref<{ save: () => Promise<boolean> } | null>(null)
const audioInteracting = ref(false)

const createFolderUuid = computed(
  () =>
    folderStore.activeFolder?.uuid ??
    folderStore.folders.find((f) => f.name === route.query.folder || f.uuid === route.query.folder)?.uuid ??
    null,
)

const openEditor = (todo: Todo | null) => {
  endLongPress()
  if (todo) endHover(todo.uuid)
  editorNote.value = todo
  editorOpen.value = true
}

const closeEditor = () => {
  editorOpen.value = false
  // Heights may have changed (MasonryGrid also observes card sizes; this covers the same tick).
  refreshGrids()
}

// Remounting the grids briefly empties them. Hold the list's current height until the new grids
// have laid out, so the document never shrinks and the browser never moves the scroll position.
const listRootRef = ref<HTMLElement>()
let heightHoldTimer: ReturnType<typeof setTimeout> | null = null
const releaseHeight = () => {
  if (heightHoldTimer) clearTimeout(heightHoldTimer)
  heightHoldTimer = null
  if (listRootRef.value) listRootRef.value.style.minHeight = ''
}
const holdHeight = () => {
  const el = listRootRef.value
  if (!el) return
  el.style.minHeight = `${el.offsetHeight}px`
  if (heightHoldTimer) clearTimeout(heightHoldTimer)
  // Released when the grids report ready (watch below); this is the safety net.
  heightHoldTimer = setTimeout(releaseHeight, 1500)
}
const remountGrids = () => {
  holdHeight()
  gridKey.value++
}
watch(
  () => [pinnedListRef.value?.ready, unpinnedListRef.value?.ready] as const,
  ([pinnedReady, unpinnedReady]) => {
    if (!heightHoldTimer) return
    const pinnedDone = !pinnedListRef.value || pinnedReady
    const unpinnedDone = !unpinnedListRef.value || unpinnedReady
    if (pinnedDone && unpinnedDone) requestAnimationFrame(releaseHeight)
  },
)
onUnmounted(releaseHeight)

// Infinite scroll for every list (notes, trash, archive, search): load the next page about a
// screen before the end, and keep space for the spinner so the page height doesn't jump.
const sentinelRef = ref<HTMLElement>()
useInfiniteScroll(sentinelRef, () => todoStore.loadMore(), {
  enabled: () => todoStore.hasMore && !todoStore.loading,
  busy: () => todoStore.loadingMore,
})

const {
  multiSelectMode,
  selectedIds,
  isSelected,
  hasCheckbox,
  hideHoverCheckboxes,
  clearHoverTimers,
  cancelLongPress,
  startHover,
  endHover,
  toggleSelect,
  exitMultiSelect,
  startLongPress,
  endLongPress,
  allSelectedPinned,
  allSelectedUnpinned,
  allSelectedDeleted,
} = useTodoSelection({
  filteredTodos,
  isDragging,
  audioInteracting,
  isTodoEditing: () => editorOpen.value,
  tap,
})

const { handleReorder } = useSortableReorder({
  pinnedListRef,
  unpinnedListRef,
  isDragging,
})

// M-03: keep the grids mounted after edits. MasonryGrid adds/removes items and relayouts itself;
// only an order it cannot reproduce (kept items moved, several inserts, a reorder rollback) remounts.
const keysOf = (list: Todo[]) => list.map((t) => t.uuid)
const layoutOrder = { pinned: [] as string[], unpinned: [] as string[] }
const syncLayoutOrder = () => {
  layoutOrder.pinned = keysOf(visiblePinned.value)
  layoutOrder.unpinned = keysOf(visibleUnpinned.value)
}
watch(gridKey, syncLayoutOrder)
watch(
  () => `${keysOf(visiblePinned.value).join()}|${keysOf(visibleUnpinned.value).join()}`,
  () => {
    const pinned = keysOf(visiblePinned.value)
    const unpinned = keysOf(visibleUnpinned.value)
    const remount = needsRemount(layoutOrder.pinned, pinned) || needsRemount(layoutOrder.unpinned, unpinned)
    layoutOrder.pinned = pinned
    layoutOrder.unpinned = unpinned
    if (remount) remountGrids()
  },
)
const refreshGrids = () =>
  nextTick(() => {
    pinnedListRef.value?.refreshLayout?.()
    unpinnedListRef.value?.refreshLayout?.()
  })

const onPinnedReorder = (uuid: string, newIndex: number) => {
  layoutOrder.pinned = moveKey(layoutOrder.pinned, uuid, newIndex)
  handleReorder('pinned', uuid, newIndex)
}
const onUnpinnedReorder = (uuid: string, newIndex: number) => {
  layoutOrder.unpinned = moveKey(layoutOrder.unpinned, uuid, newIndex)
  handleReorder('unpinned', uuid, newIndex)
}

const { show: showToast, notify, flushAll } = useUndoToast()

const {
  showBulkDeleteDialog,
  bulkDeleteIds,
  requestBulkDelete,
  confirmBulkDelete,
  bulkRestoreSelected,
  bulkPinSelected,
  bulkArchiveSelected,
  bulkUnarchiveSelected,
} = useBulkActions({
  exitMultiSelect,
  tap,
  showToast,
  notify,
})

const inTrashOrArchive = computed(() => todoStore.filterType === 'deleted' || todoStore.filterType === 'archived')

// Esc / Android back leave multi-select.
const onSelectKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && multiSelectMode.value && !document.querySelector('[aria-modal="true"]')) exitMultiSelect()
}
onMounted(() => document.addEventListener('keydown', onSelectKeydown))
onUnmounted(() => {
  document.removeEventListener('keydown', onSelectKeydown)
  if (multiSelectMode.value) useBackHandler().pop()
})
watch(multiSelectMode, (on) => {
  if (on) useBackHandler().push(exitMultiSelect)
  else useBackHandler().pop()
})

// --- Event handlers ---

const wasDragging = ref(false)

const onDragStart = () => {
  isDragging.value = true
  wasDragging.value = true
  hideHoverCheckboxes()
  clearHoverTimers()
  cancelLongPress()
}

const onDragEnd = () => {
  isDragging.value = false
}

const viewTodo = ref<Todo | null>(null)

const handleCardClick = (todo: Todo) => {
  if (wasDragging.value) {
    wasDragging.value = false
    return
  }
  if (multiSelectMode.value) toggleSelect(todo.uuid)
  else if (todo.deleted || todo.is_archived) viewTodo.value = todo
  else openEditor(todo)
}

const toggleCompletion = async (todo: Todo) => {
  endHover(todo.uuid)
  tap()
  await todoStore.toggleTodoCompletion(todo.uuid).catch(() => {})
}

const snoozeReminder = async (todo: Todo, at: string) => {
  tap()
  try {
    await todoStore.snoozeTodo(todo.uuid, at)
    notify(`snoozed until ${formatReminderTime(at)}`, 3000)
  } catch {
    notify('failed to snooze reminder', 3000, 'error')
  }
}

const completeReminder = async (todo: Todo) => {
  tap()
  try {
    await todoStore.completeTodo(todo)
    notify('marked done', 3000)
  } catch {
    notify('failed to mark done', 3000, 'error')
  }
}

const snoozeViewTodo = async (at: string) => {
  const todo = viewTodo.value
  if (!todo) return
  await todoStore.snoozeTodo(todo.uuid, at).catch(() => {})
  viewTodo.value = null
}

const togglePin = async (todo: Todo) => {
  endHover(todo.uuid)
  tap()
  await todoStore.togglePin(todo.uuid).catch(() => {})
}

const requestDelete = (todo: Todo) => {
  todoToDelete.value = todo
  showDeleteDialog.value = true
}

const confirmDelete = () => {
  if (!todoToDelete.value) return
  showDeleteDialog.value = false
  const todo = todoToDelete.value
  if (editorOpen.value && editorNote.value?.uuid === todo.uuid) closeEditor()
  const isPermanent = todo.deleted
  tap()
  const snapshot = todoStore.deleteTodo(todo.uuid, isPermanent)
  todoToDelete.value = null
  showToast(
    isPermanent ? 'deleted forever' : 'moved to trash',
    () => todoStore.deleteTodoCommit(todo.uuid),
    () => todoStore.deleteTodoRollback(snapshot),
  )
}

const restoreTodo = (todo: Todo) => {
  if (todoStore.filterType === 'archived') {
    tap()
    todoStore.unarchiveNote(todo.uuid)
    return
  }
  // Archived note in an include-archived search: unarchive, then refresh the results.
  if (todo.is_archived) {
    tap()
    todoStore
      .unarchiveNote(todo.uuid)
      .then(() => refreshSearch())
      .catch(() => notify('failed to unarchive note', 3000, 'error'))
    return
  }
  tap()
  const snapshot = todoStore.restoreTodo(todo.uuid)
  showToast(
    'note restored',
    () => todoStore.restoreTodoCommit(todo.uuid),
    () => todoStore.restoreTodoRollback(snapshot),
  )
}

const archiveNote = async (todo: Todo) => {
  tap()
  const removed = await todoStore.archiveNote(todo.uuid)
  showToast(
    'note archived',
    () => Promise.resolve(),
    () => todoStore.unarchiveNote(todo.uuid, removed ?? undefined),
  )
}

// --- Move to folder ---

type MoveSource = 'card' | 'editor' | 'view' | 'bulk'
const moveIds = ref<string[]>([])
const moveSource = ref<MoveSource>('card')
const moving = ref(false)

const moveCurrentFolder = computed(() => {
  const current = new Set(moveIds.value.map((id) => todoStore.todos.find((t) => t.uuid === id)?.folder ?? null))
  return current.size === 1 ? [...current][0]! : null
})

// Non-archived folders except the note's current one and the reminders view (cross-folder by reminder).
const moveFolderOptions = computed(() =>
  [...folderStore.defaultFolders, ...folderStore.customFolders].filter(
    (f) => f && !f.is_archived && !(f.is_default && f.name === 'reminders') && f.uuid !== moveCurrentFolder.value && !folderStore.isPendingFolder(f.uuid),
  ),
)

const moveDialogRef = ref<HTMLElement | null>(null)
watch(
  () => moveIds.value.length > 0,
  (open) => {
    if (open) {
      useBackHandler().push(() => cancelMove())
      nextTick(() => moveDialogRef.value?.querySelector('button')?.focus())
    } else {
      useBackHandler().pop()
    }
  },
)

const requestMove = (ids: string[], source: MoveSource) => {
  if (!ids.length) return
  if (source === 'card') ids.forEach((id) => endHover(id))
  moveSource.value = source
  moveIds.value = [...ids]
}

const cancelMove = () => {
  moveIds.value = []
}

const confirmMove = async (folder: Folder) => {
  if (moving.value) return
  const ids = [...moveIds.value]
  const source = moveSource.value
  moveIds.value = []
  tap()
  moving.value = true
  try {
    // The editor saved its edits before asking to move.
    if (source === 'editor') {
      closeEditor()
    } else if (source === 'view') {
      viewTodo.value = null
    } else if (source === 'bulk') {
      exitMultiSelect()
    }
    const originals = new Map(ids.map((id) => [id, todoStore.todos.find((t) => t.uuid === id)]))
    const results = await Promise.allSettled(ids.map((id) => todoStore.moveTodo(id, folder.uuid)))
    const moved = ids.filter((_, i) => results[i]!.status === 'fulfilled')
    const failed = ids.length - moved.length
    if (moved.length) {
      showToast(
        moved.length === 1 ? `moved to ${folder.name}` : `${moved.length} notes moved to ${folder.name}`,
        () => {},
        () => {
          for (const id of moved) {
            const original = originals.get(id)
            if (!original?.folder) continue
            todoStore.moveTodo(id, original.folder, { ...original, folder: folder.uuid }).catch(() => notify('failed to undo move', 3000, 'error'))
          }
        },
      )
    }
    if (failed) notify(failed === 1 && ids.length === 1 ? 'failed to move note' : `failed to move ${failed} notes`, 3000, 'error')
  } finally {
    moving.value = false
  }
}

// --- Lifecycle ---

const api = useTodoApi()
const showEmptyTrashDialog = ref(false)
const emptyingTrash = ref(false)

const confirmEmptyTrash = async () => {
  emptyingTrash.value = true
  try {
    await api.emptyTrash()
    todoStore.emptyTrashLocal()
  } catch {
    /* silently fail */
  } finally {
    emptyingTrash.value = false
    showEmptyTrashDialog.value = false
  }
}

// Editor actions arrive after the editor saved its edits.
const onEditorArchive = (todo: Todo) => {
  closeEditor()
  archiveNote(todo)
}
const onEditorToggleCompletion = (todo: Todo) => {
  closeEditor()
  toggleCompletion(todo)
}

const uid = useId()
const viewTitleId = `${uid}-view-title`
const moveTitleId = `${uid}-move-title`
const viewMeta = computed(() => {
  const t = viewTodo.value
  if (!t) return ''
  if (t.deleted) return 'in trash'
  if (t.is_archived) return 'archived'
  if (t.reminder_at && !t.completed) return `reminder · ${formatReminderTime(t.reminder_at)}`
  return ''
})

// Shared TodoCard bindings (one place instead of one copy per section).
const cardProps = (todo: Todo, pinned: boolean, draggable = false, sectionSize = 0) => ({
  todo,
  showHandle: draggable && sectionSize > 1,
  showStatusTime: !isSearching.value && (todo.deleted || !!todo.is_archived),
  pinned,
  selected: isSelected(todo.uuid),
  showCheckbox: hasCheckbox(todo.uuid),
  multiSelectMode: multiSelectMode.value,
  isTaskFolder: isTaskCard(todo),
  crossFolder: isSearching.value,
  folderName: folderNameOf(todo),
  draggable,
})
const cardListeners = (todo: Todo) => ({
  'click': () => handleCardClick(todo),
  'toggle-pin': () => togglePin(todo),
  'request-delete': () => requestDelete(todo),
  'request-archive': () => archiveNote(todo),
  'request-move': () => requestMove([todo.uuid], 'card'),
  'toggle-completion': () => toggleCompletion(todo),
  'restore': () => restoreTodo(todo),
  'audio-interact': (v: boolean) => (audioInteracting.value = v),
  'toggle-select': () => toggleSelect(todo.uuid),
  'start-hover': () => startHover(todo.uuid),
  'end-hover': () => endHover(todo.uuid),
  'start-long-press': () => startLongPress(todo.uuid),
  'end-long-press': () => endLongPress(),
})

const editFromView = () => {
  const todo = viewTodo.value
  if (!todo) return
  viewTodo.value = null
  openEditor(todo)
}

onUnmounted(() => {
  if (spinnerTimer) clearTimeout(spinnerTimer)
  flushAll()
})

defineExpose({
  openCreate: () => openEditor(null),
  openEmptyTrash: () => {
    showEmptyTrashDialog.value = true
  },
  openNote: (uuid: string, onClose?: () => void) => {
    const todo = filteredTodos.value.find((t) => t.uuid === uuid)
    if (todo) {
      viewTodo.value = todo
      if (onClose) {
        const stop = watch(viewTodo, (v) => {
          if (!v) {
            onClose()
            stop()
          }
        })
      }
    }
  },
})
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="refreshingInBackground"
        class="pointer-events-none fixed inset-x-0 top-0 z-banner h-0.5 animate-pulse bg-accent/70"
        role="progressbar"
        aria-label="refreshing notes"
      />
    </Transition>
  </Teleport>

  <div v-if="loading && todoStore.initialLoad" class="flex items-center justify-center py-20">
    <AppSpinner v-if="showSpinner" class="text-ink-faint" />
  </div>
  <div
    v-else-if="!loading && filteredTodos.length === 0 && todoStore.loadError"
    class="flex flex-col items-center justify-center px-6 py-20 text-center"
    role="alert"
  >
    <p class="text-title font-bold text-ink-muted lowercase">couldn't load notes</p>
    <p class="mt-1 max-w-xs text-body text-ink-subtle lowercase">{{ todoStore.loadError }}</p>
    <AppButton variant="secondary" size="sm" class="mt-4" @click="todoStore.retryLoad()">
      <Icon name="uil:redo" class="size-4" aria-hidden="true" />
      try again
    </AppButton>
  </div>
  <div v-else-if="!loading && filteredTodos.length === 0" class="flex flex-col items-center justify-center px-6 py-20 text-center">
    <p class="text-title font-bold text-ink-muted lowercase">{{ emptyState.title }}</p>
    <p class="mt-1 max-w-xs text-body text-ink-subtle lowercase">{{ emptyState.hint }}</p>
    <AppButton v-if="emptyState.action" variant="secondary" size="sm" class="mt-4" @click="openEditor(null)">
      <Icon name="uil:plus" class="size-4" aria-hidden="true" />
      {{ emptyState.action }}
    </AppButton>
  </div>

  <div v-else ref="listRootRef" class="pt-2">
    <!-- Deleted/Archived sections (grouped by date) -->
    <template v-if="todoStore.filterType === 'deleted' || todoStore.filterType === 'archived'">
      <section v-for="section in deletedSections" :key="section.label" class="mb-8">
        <h2 class="mb-1 ml-[calc(var(--masonry-gap,20px)/2)] text-meta text-ink-subtle lowercase">{{ section.label }}</h2>
        <MasonryGrid :key="section.label + '-' + gridKey" :items="section.todos" key-field="uuid" :drag-enabled="false">
          <template #default="{ item: todo }">
            <TodoCard v-bind="cardProps(todo, false)" v-on="cardListeners(todo)" />
          </template>
        </MasonryGrid>
      </section>
    </template>

    <!-- Reminders: time-ordered list -->
    <ReminderList
      v-else-if="isRemindersFolder && !isSearching"
      :todos="filteredTodos"
      @open="openEditor"
      @snooze="snoozeReminder"
      @done="completeReminder"
    />

    <!-- Pinned section (normal + tasks) -->
    <template v-else>
      <div v-if="isTasksFolder && !isSearching && completedCount > 0" class="mb-2 flex justify-end">
        <AppButton
          variant="ghost"
          size="sm"
          :class="hideCompleted && 'bg-ink/10 text-ink'"
          :aria-pressed="hideCompleted"
          @click="hideCompleted = !hideCompleted"
        >
          <Icon :name="hideCompleted ? 'uil:eye-slash' : 'uil:eye'" class="size-4" aria-hidden="true" />
          hide completed ({{ completedCount }})
        </AppButton>
      </div>
      <section v-if="visiblePinned.length > 0" class="mb-8">
        <h2 class="mb-1 ml-[calc(var(--masonry-gap,20px)/2)] text-meta text-ink-subtle lowercase">pinned</h2>
        <MasonryGrid
          :key="'pinned-' + gridKey"
          ref="pinnedListRef"
          :items="visiblePinned"
          key-field="uuid"
          :drag-enabled="!isSearching"
          @reorder="onPinnedReorder"
          @drag-start="onDragStart"
          @drag-end="onDragEnd"
        >
          <template #default="{ item: todo }">
            <TodoCard v-bind="cardProps(todo, true, !isSearching, visiblePinned.length)" v-on="cardListeners(todo)" />
          </template>
        </MasonryGrid>
      </section>

      <!-- Others section -->
      <section v-if="visibleUnpinned.length > 0">
        <h2 v-if="visiblePinned.length > 0" class="mb-1 ml-[calc(var(--masonry-gap,20px)/2)] text-meta text-ink-subtle lowercase">others</h2>
        <MasonryGrid
          :key="'unpinned-' + gridKey"
          ref="unpinnedListRef"
          :items="visibleUnpinned"
          key-field="uuid"
          :drag-enabled="!isSearching"
          @reorder="onUnpinnedReorder"
          @drag-start="onDragStart"
          @drag-end="onDragEnd"
        >
          <template #default="{ item: todo }">
            <TodoCard v-bind="cardProps(todo, false, !isSearching, visibleUnpinned.length)" v-on="cardListeners(todo)" />
          </template>
        </MasonryGrid>
      </section>
    </template>
    <div v-if="todoStore.hasMore" ref="sentinelRef" class="flex h-16 items-center justify-center" aria-hidden="true">
      <AppSpinner v-if="todoStore.loadingMore" class="text-ink-faint" />
    </div>
  </div>

  <!-- Multi-select bar: overlays the top of the page so the grid never moves -->
  <Teleport to="body">
    <Transition name="slide">
      <div
        v-if="multiSelectMode"
        class="fixed inset-x-0 top-0 z-drawer flex h-14 items-center gap-1 bg-bg/95 px-2 shadow-md ring-1 ring-line backdrop-blur sm:px-4 lg:in-data-[sidebar=expanded]:left-56"
        role="toolbar"
        aria-label="selected notes"
      >
        <AppButton variant="ghost" icon aria-label="clear selection" title="clear selection" @click="exitMultiSelect">
          <Icon name="uil:times" class="size-5" aria-hidden="true" />
        </AppButton>
        <span class="mr-auto pl-1 text-body text-ink lowercase" aria-live="polite">{{ selectedIds.length }} selected</span>
        <template v-if="!inTrashOrArchive">
          <AppButton
            v-if="allSelectedUnpinned && !isRemindersFolder"
            variant="ghost"
            icon
            aria-label="pin"
            title="pin"
            @click="bulkPinSelected(selectedIds, true)"
          >
            <Icon name="uil:bookmark" class="size-4" aria-hidden="true" />
          </AppButton>
          <AppButton
            v-if="allSelectedPinned && !isRemindersFolder"
            variant="ghost"
            icon
            class="text-accent-ink"
            aria-label="unpin"
            title="unpin"
            @click="bulkPinSelected(selectedIds, false)"
          >
            <Icon name="uil:bookmark-full" class="size-4" aria-hidden="true" />
          </AppButton>
          <AppButton variant="ghost" icon aria-label="move to folder" title="move to folder" @click="requestMove(selectedIds, 'bulk')">
            <Icon name="uil:folder" class="size-4" aria-hidden="true" />
          </AppButton>
          <AppButton variant="ghost" icon aria-label="archive" title="archive" @click="bulkArchiveSelected(selectedIds)">
            <Icon name="uil:archive" class="size-4" aria-hidden="true" />
          </AppButton>
        </template>
        <AppButton
          v-if="todoStore.filterType === 'deleted'"
          variant="ghost"
          icon
          aria-label="restore"
          title="restore"
          @click="bulkRestoreSelected(selectedIds)"
        >
          <Icon name="uil:redo" class="size-4" aria-hidden="true" />
        </AppButton>
        <AppButton
          v-if="todoStore.filterType === 'archived'"
          variant="ghost"
          icon
          aria-label="unarchive"
          title="unarchive"
          @click="bulkUnarchiveSelected(selectedIds)"
        >
          <Icon name="uil:archive-alt" class="size-4" aria-hidden="true" />
        </AppButton>
        <AppButton
          variant="ghost"
          icon
          class="hover:text-danger-ink"
          :aria-label="allSelectedDeleted ? 'delete forever' : 'move to trash'"
          :title="allSelectedDeleted ? 'delete forever' : 'move to trash'"
          @click="requestBulkDelete(selectedIds)"
        >
          <Icon name="uil:trash-alt" class="size-4" aria-hidden="true" />
        </AppButton>
      </div>
    </Transition>
  </Teleport>

  <NoteEditor
    ref="noteEditorRef"
    :open="editorOpen"
    :note="editorNote"
    :folder-uuid="createFolderUuid"
    @close="closeEditor"
    @move="(n: Todo) => requestMove([n.uuid], 'editor')"
    @archive="onEditorArchive"
    @toggle-completion="onEditorToggleCompletion"
    @delete="requestDelete"
  />

  <!-- Read-only view: trash / archive, and notes opened from a reminder (?open=) -->
  <ModalOverlay :show="!!viewTodo" :labelledby="viewTitleId" @close="viewTodo = null" @click.self="viewTodo = null">
    <div
      v-if="viewTodo"
      class="mx-4 flex max-h-[85vh] w-full max-w-xl flex-col gap-3 rounded-lg p-6 text-ink shadow-xl"
      :class="noteColors[viewTodo.color]?.bg || 'bg-gray-700'"
    >
      <ImagePreview v-if="viewTodo.thumbnail || viewTodo.image" :src="viewTodo.thumbnail || viewTodo.image!" :padding="6" class="shrink-0" />
      <h2 :id="viewTitleId" class="text-title font-bold break-words text-ink" :class="!viewTodo.title && 'text-ink-subtle'">
        {{ viewTodo.title || 'untitled' }}
      </h2>
      <p v-if="viewMeta" class="-mt-2 text-meta text-ink-subtle lowercase">{{ viewMeta }}</p>
      <div class="min-h-0 overflow-y-auto">
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-if="viewTodo.body" class="note-prose text-body text-wrap wrap-break-word text-ink" v-html="viewTodo.body" />
        <div v-if="viewTodo.link_previews?.length" class="mt-3 flex flex-col gap-1">
          <LinkPreviewCard v-for="lp in viewTodo.link_previews" :key="lp.url" :preview="lp" />
        </div>
      </div>
      <AudioPlayer v-if="viewTodo.audio" :src="viewTodo.audio" class="shrink-0" />
      <div class="-mx-2 flex shrink-0 flex-wrap items-center gap-1" role="toolbar" aria-label="note actions">
        <template v-if="!viewTodo.deleted && !viewTodo.is_archived">
          <AppButton
            variant="ghost"
            size="sm"
            icon
            :aria-label="viewTodo.completed ? 'mark not done' : 'mark done'"
            :title="viewTodo.completed ? 'mark not done' : 'mark done'"
            @click="toggleCompletion(viewTodo); viewTodo = null"
          >
            <Icon :name="viewTodo.completed ? 'uil:check-circle' : 'uil:circle'" class="size-4" aria-hidden="true" />
          </AppButton>
          <ReminderPicker v-if="viewTodo.reminder_at && !viewTodo.completed" snooze @pick="snoozeViewTodo" />
          <AppButton variant="ghost" size="sm" icon aria-label="move to folder" title="move to folder" @click="requestMove([viewTodo.uuid], 'view')">
            <Icon name="uil:folder" class="size-4" aria-hidden="true" />
          </AppButton>
          <AppButton variant="ghost" size="sm" icon aria-label="move to trash" title="move to trash" @click="requestDelete(viewTodo); viewTodo = null">
            <Icon name="uil:trash-alt" class="size-4" aria-hidden="true" />
          </AppButton>
        </template>
        <template v-else>
          <AppButton variant="ghost" size="sm" @click="restoreTodo(viewTodo); viewTodo = null">
            <Icon :name="viewTodo.deleted ? 'uil:redo' : 'uil:archive-alt'" class="size-4" aria-hidden="true" />
            {{ viewTodo.deleted ? 'restore' : 'unarchive' }}
          </AppButton>
          <AppButton v-if="viewTodo.deleted" variant="danger" size="sm" @click="requestDelete(viewTodo); viewTodo = null">
            delete forever
          </AppButton>
        </template>
        <div class="ml-auto flex items-center gap-2">
          <AppButton variant="ghost" size="sm" @click="viewTodo = null">close</AppButton>
          <AppButton v-if="!viewTodo.deleted && !viewTodo.is_archived" variant="primary" size="sm" @click="editFromView">edit</AppButton>
        </div>
      </div>
    </div>
  </ModalOverlay>

  <!-- Move to folder picker -->
  <ModalOverlay :show="moveIds.length > 0" raised :labelledby="moveTitleId" @close="cancelMove" @click.self="cancelMove">
    <div ref="moveDialogRef" class="mx-4 w-full max-w-xs rounded-lg bg-surface p-5 text-ink shadow-xl">
      <h2 :id="moveTitleId" class="mb-3 text-title font-bold lowercase">
        {{ moveIds.length > 1 ? `move ${moveIds.length} notes to` : 'move to' }}
      </h2>
      <ul v-if="moveFolderOptions.length" class="-mx-2 max-h-64 overflow-y-auto">
        <li v-for="folder in moveFolderOptions" :key="folder.uuid">
          <button
            type="button"
            class="flex h-10 w-full cursor-pointer items-center gap-2 rounded-md px-3 text-left text-body text-ink-muted transition-colors duration-fast hover:bg-ink/10 hover:text-ink focus-ring-inset"
            :title="folder.name"
            @click="confirmMove(folder)"
          >
            <Icon name="uil:folder" class="size-4 shrink-0 text-ink-subtle" aria-hidden="true" />
            <span class="truncate">{{ folder.name }}</span>
          </button>
        </li>
      </ul>
      <p v-else class="text-body text-ink-subtle lowercase">no other folders yet. create one from the menu.</p>
      <div class="mt-3 flex justify-end">
        <AppButton variant="ghost" size="sm" class="-mr-2" @click="cancelMove">cancel</AppButton>
      </div>
    </div>
  </ModalOverlay>

  <ConfirmDialog
    v-model="showDeleteDialog"
    :title="todoToDelete?.deleted ? 'delete forever?' : 'move to trash?'"
    :message="todoToDelete?.deleted ? 'this note will be deleted for good. this can\'t be undone.' : 'you can restore it from the trash.'"
    :confirm-text="todoToDelete?.deleted ? 'delete forever' : 'move to trash'"
    @confirm="confirmDelete"
  />

  <ConfirmDialog
    v-model="showBulkDeleteDialog"
    :title="allSelectedDeleted ? `delete ${bulkDeleteIds.length === 1 ? '1 note' : `${bulkDeleteIds.length} notes`} forever?` : `move ${bulkDeleteIds.length === 1 ? '1 note' : `${bulkDeleteIds.length} notes`} to trash?`"
    :message="allSelectedDeleted ? 'this can\'t be undone.' : 'you can restore them from the trash.'"
    :confirm-text="allSelectedDeleted ? 'delete forever' : 'move to trash'"
    @confirm="confirmBulkDelete"
  />

  <ConfirmDialog
    v-model="showEmptyTrashDialog"
    title="empty trash?"
    message="every note in the trash will be deleted forever. this can't be undone."
    confirm-text="empty trash"
    loading-text="emptying trash…"
    :loading="emptyingTrash"
    @confirm="confirmEmptyTrash"
  />
</template>
