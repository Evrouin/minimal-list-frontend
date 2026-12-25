<!--
  AppSidebar: app navigation. Rendered once by layouts/default.vue and layouts/admin.vue.

  Modes (from useUiStore)
    lg and up   persistent 224px column, no scrim, not modal. Collapsed state persists
                (ui.sidebarCollapsed); collapsed = off-screen and inert.
    below lg    drawer (role=dialog, aria-modal) with scrim, edge-swipe open / swipe close,
                Esc, focus trap, Android back (useBackHandler).
  Toggles: any button with aria-controls="app-sidebar" calling ui.openSidebar()/toggleSidebar(),
  PageHeader's built-in hamburger, or the `[` key (layouts).

  Content: wordmark, system views (notes, tasks, reminders), `folders` group (custom folders with a
  per-row ⋯ menu: rename / archive / delete, `+ new folder`), archive, trash, settings, admin.
  Reorder custom folders by dragging the handle (mouse/pen) or after a 300ms long-press (touch);
  rows keep native touch scrolling.
-->
<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useUiStore } from '~/stores/ui'
import { useFolderStore } from '~/stores/folders'
import { useFolders, folderErrorMessage, OFFLINE_DELETE_MESSAGE } from '~/composables/useFolders'
import { useBackHandler } from '~/composables/useBackHandler'
import type { Folder } from '~/types/folder'

const authStore = useAuthStore()
const ui = useUiStore()
const folderStore = useFolderStore()
const { online } = useOnline()
const { notify } = useUndoToast()
const { tap } = useHaptics()
const { createFolder, renameFolder, deleteFolder, reorderFolders, archiveFolder, flushPendingFolders } = useFolders({
  online,
  onSyncError: (message) => notify(message, 4000, 'error'),
})

// Replay folder create/rename queued while offline.
watch(online, (isOnline) => {
  if (isOnline && folderStore.pendingOps.length) flushPendingFolders()
})
onMounted(() => {
  if (folderStore.pendingOps.length && navigator.onLine) flushPendingFolders()
})
// The flush pauses while rate limited (FE-07); replay once the wait is over.
const stopRateLimitWatch = onRateLimitEnd(() => {
  if (online.value && folderStore.pendingOps.length) flushPendingFolders()
})
onBeforeUnmount(stopRateLimitWatch)
const route = useRoute()
const router = useRouter()
const { showNoteCount } = useSettings()

const isDrawer = computed(() => !ui.isDesktop)
const visible = computed(() => (ui.isDesktop ? true : ui.sidebarOpen))
const close = () => ui.closeSidebar()

// --- Drawer keyboard access: focus moves into the panel on open, Tab cycles inside it, focus returns on close ---
const panelRef = ref<HTMLElement | null>(null)
const collapseBtnRef = ref<{ $el?: HTMLElement } | null>(null)
let returnFocusEl: HTMLElement | null = null
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'

const focusables = () =>
  Array.from(panelRef.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((el) => el.offsetParent !== null || el === document.activeElement)

const onDrawerKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    // Esc in the rename/new-folder input or an open menu only closes that.
    if (renamingUuid.value || menuFor.value || addingFolder.value) return
    close()
    return
  }
  if (e.key !== 'Tab' || !panelRef.value) return
  const items = focusables()
  if (!items.length) return
  const first = items[0]!
  const last = items[items.length - 1]!
  const active = document.activeElement as HTMLElement | null
  const inside = !!active && panelRef.value.contains(active)
  if (e.shiftKey && (active === first || !inside)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && (active === last || !inside)) {
    e.preventDefault()
    first.focus()
  }
}

watch(
  () => ui.sidebarOpen,
  (val) => {
    if (val) {
      useBackHandler().push(close)
      document.addEventListener('keydown', onDrawerKeydown)
      returnFocusEl = document.activeElement instanceof HTMLElement ? document.activeElement : null
      nextTick(() => {
        const current = panelRef.value?.querySelector<HTMLElement>('[aria-current="page"]')
        ;(current ?? focusables()[0])?.focus()
      })
    } else {
      useBackHandler().pop()
      document.removeEventListener('keydown', onDrawerKeydown)
      const el = returnFocusEl
      returnFocusEl = null
      if (el && document.contains(el)) nextTick(() => el.focus())
    }
  },
)

// --- Desktop collapse: keep keyboard focus on a visible control ---
const visibleToggle = () =>
  Array.from(document.querySelectorAll<HTMLElement>('button[aria-controls="app-sidebar"]')).find((el) => el.offsetParent !== null)

watch(
  () => ui.sidebarCollapsed,
  (collapsed) => {
    if (!ui.isDesktop) return
    const active = document.activeElement as HTMLElement | null
    nextTick(() => {
      if (collapsed && active && panelRef.value?.contains(active)) visibleToggle()?.focus()
      else if (!collapsed && active?.getAttribute('aria-controls') === 'app-sidebar') collapseBtnRef.value?.$el?.focus()
    })
  },
)

// --- Drawer gestures (below lg only) ---
let swipeStartX = 0
let swipeStartY = 0
const onTouchStart = (e: TouchEvent) => {
  swipeStartX = e.touches[0]!.clientX
  swipeStartY = e.touches[0]!.clientY
}
const onTouchEnd = (e: TouchEvent) => {
  if (!isDrawer.value || drag.active || drag.suppressClick) return
  const dx = e.changedTouches[0]!.clientX - swipeStartX
  const dy = Math.abs(e.changedTouches[0]!.clientY - swipeStartY)
  if (dy > 60) return
  if (!ui.sidebarOpen && swipeStartX <= 20 && dx > 50) ui.openSidebar()
  else if (ui.sidebarOpen && dx < -50) close()
}
onMounted(() => {
  document.addEventListener('touchstart', onTouchStart, { passive: true })
  document.addEventListener('touchend', onTouchEnd, { passive: true })
})
onUnmounted(() => {
  document.removeEventListener('touchstart', onTouchStart)
  document.removeEventListener('touchend', onTouchEnd)
  document.removeEventListener('keydown', onDrawerKeydown)
  document.removeEventListener('pointerdown', onOutsidePointer, true)
  endDrag()
})

// --- Active state ---
const isFolderActive = (name: string) => route.path === '/' && route.query.folder === name
const isNotesActive = computed(() => route.path === '/' && !route.query.folder)
const rowClass = (active: boolean) => [
  'group flex min-h-9 items-center gap-2.5 rounded-md px-3 text-body lowercase transition-colors duration-fast focus-ring-inset pointer-coarse:min-h-11',
  active ? 'bg-ink/10 text-ink' : 'text-ink-muted hover:bg-ink/5 hover:text-ink',
]
const countClass = 'ml-auto shrink-0 rounded-full bg-ink/10 px-1.5 text-2xs text-ink-subtle tabular-nums'

const SYSTEM_ICONS: Record<string, string> = { notes: 'uil:notes', tasks: 'uil:check-square', reminders: 'uil:bell' }
const systemViews = computed(() => {
  const defaults = folderStore.defaultFolders
  const list = defaults.length
    ? defaults.map((f) => ({ key: f.uuid, name: f.name, count: f.note_count }))
    : ['notes', 'tasks', 'reminders'].map((name) => ({ key: name, name, count: 0 }))
  return list.map((v) => ({
    ...v,
    to: v.name === 'notes' ? '/' : `/?folder=${v.name}`,
    icon: SYSTEM_ICONS[v.name] ?? 'uil:folder',
    active: v.name === 'notes' ? isNotesActive.value : isFolderActive(v.name),
  }))
})

const adminLinks = [
  { to: '/admin', label: 'dashboard', exact: true },
  { to: '/admin/users', label: 'users', exact: false },
  { to: '/admin/todos', label: 'notes', exact: false },
]
const isAdminLinkActive = (l: (typeof adminLinks)[number]) => (l.exact ? route.path === l.to : route.path.startsWith(l.to))

// --- Create folder ---
const addingFolder = ref(false)
const newFolderName = ref('')
const createError = ref('')
const creating = ref(false)
const newFolderInput = ref<HTMLInputElement | null>(null)
const addFolderBtn = ref<HTMLElement | null>(null)

watch(newFolderName, () => {
  createError.value = ''
})

const startAdd = () => {
  addingFolder.value = true
  nextTick(() => newFolderInput.value?.focus())
}
const cancelAdd = (refocus = true) => {
  addingFolder.value = false
  newFolderName.value = ''
  createError.value = ''
  if (refocus) nextTick(() => addFolderBtn.value?.focus())
}
const onAddBlur = () => {
  if (!newFolderName.value.trim() && !creating.value) cancelAdd(false)
}

const submitCreate = async () => {
  const name = newFolderName.value.trim()
  if (!name || creating.value) return
  creating.value = true
  createError.value = ''
  try {
    await createFolder(name)
    newFolderName.value = ''
    addingFolder.value = false
  } catch (e: unknown) {
    createError.value = folderErrorMessage(e, 'failed to create')
  } finally {
    creating.value = false
  }
}

// --- Rename folder ---
const renamingUuid = ref<string | null>(null)
const renameValue = ref('')
const renameError = ref('')

const startRename = (folder: Folder) => {
  closeMenu(false)
  renamingUuid.value = folder.uuid
  renameValue.value = folder.name
  renameError.value = ''
  nextTick(() => {
    const el = document.getElementById(`rename-${folder.uuid}`) as HTMLInputElement | null
    el?.focus()
    el?.select()
  })
}

const submitRename = async (uuid: string) => {
  if (renamingUuid.value !== uuid) return
  const name = renameValue.value.trim()
  if (!name) {
    renamingUuid.value = null
    return
  }
  renameError.value = ''
  try {
    await renameFolder(uuid, name)
    renamingUuid.value = null
  } catch (e: unknown) {
    renameError.value = folderErrorMessage(e, 'failed to rename')
  }
}

const cancelRename = () => {
  const uuid = renamingUuid.value
  renamingUuid.value = null
  renameError.value = ''
  if (uuid) nextTick(() => document.getElementById(`folder-menu-btn-${uuid}`)?.focus())
}

// --- Per-folder ⋯ menu ---
const menuFor = ref<string | null>(null)
const menuPos = ref<{ top: number; left: number }>({ top: 0, left: 0 })
const menuRef = ref<HTMLElement | null>(null)
const MENU_WIDTH = 160

const menuFolder = computed(() => folderStore.customFolders.find((f) => f.uuid === menuFor.value) ?? null)
const canArchive = (f: Folder) => online.value && !folderStore.isPendingFolder(f.uuid)
const canDelete = (f: Folder) => online.value || folderStore.isPendingFolder(f.uuid)

const menuItems = () => Array.from(menuRef.value?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])

const openMenu = (folder: Folder, e: MouseEvent) => {
  if (menuFor.value === folder.uuid) {
    closeMenu()
    return
  }
  const btn = e.currentTarget as HTMLElement
  const rect = btn.getBoundingClientRect()
  const menuHeight = 120
  const top = rect.bottom + 4 + menuHeight > window.innerHeight ? rect.top - 4 - menuHeight : rect.bottom + 4
  menuPos.value = { top, left: Math.max(8, rect.right - MENU_WIDTH) }
  menuFor.value = folder.uuid
  document.addEventListener('pointerdown', onOutsidePointer, true)
  nextTick(() => menuItems()[0]?.focus())
}

const closeMenu = (refocus = true) => {
  const uuid = menuFor.value
  menuFor.value = null
  document.removeEventListener('pointerdown', onOutsidePointer, true)
  if (refocus && uuid) nextTick(() => document.getElementById(`folder-menu-btn-${uuid}`)?.focus())
}

function onOutsidePointer(e: PointerEvent) {
  const t = e.target as Node
  if (menuRef.value?.contains(t)) return
  if ((t as HTMLElement).closest?.(`#folder-menu-btn-${menuFor.value}`)) return
  closeMenu(false)
}

const onMenuKeydown = (e: KeyboardEvent) => {
  const items = menuItems()
  const i = items.indexOf(document.activeElement as HTMLElement)
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeMenu()
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    items[(i + 1) % items.length]?.focus()
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    items[(i - 1 + items.length) % items.length]?.focus()
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    ;(e.key === 'Home' ? items[0] : items[items.length - 1])?.focus()
  } else if (e.key === 'Tab') {
    closeMenu(false)
  }
}

const menuAction = (action: 'rename' | 'archive' | 'delete') => {
  const folder = menuFolder.value
  if (!folder) return
  if (action === 'rename') return startRename(folder)
  closeMenu(false)
  if (action === 'archive') archivingFolder.value = folder
  else deletingFolder.value = folder
}

// --- Delete folder ---
const deletingFolder = ref<Folder | null>(null)

const confirmDelete = async () => {
  if (!deletingFolder.value) return
  const uuid = deletingFolder.value.uuid
  const wasActive = folderStore.activeFolder?.uuid === uuid
  deletingFolder.value = null
  try {
    await deleteFolder(uuid)
  } catch (e: unknown) {
    notify((e as { message?: string })?.message === OFFLINE_DELETE_MESSAGE ? OFFLINE_DELETE_MESSAGE : 'failed to delete folder', 3000, 'error')
    return
  }
  if (wasActive) router.push('/')
}

// --- Archive folder ---
const archivingFolder = ref<Folder | null>(null)

const confirmArchive = async () => {
  if (!archivingFolder.value) return
  const uuid = archivingFolder.value.uuid
  const wasActive = folderStore.activeFolder?.uuid === uuid
  archivingFolder.value = null
  try {
    await archiveFolder(uuid)
  } catch {
    notify(online.value ? 'failed to archive folder' : 'go online to archive', 3000, online.value ? 'error' : 'info')
    return
  }
  if (wasActive) router.push('/')
}

const noteCountLabel = (n: number) => `${n} note${n !== 1 ? 's' : ''}`

// --- Drag-to-reorder custom folders: handle (mouse/pen) or long-press (touch) ---
const LONG_PRESS_MS = 300
const MOVE_TOLERANCE = 8
const dragIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)
const folderItemRefs = ref<HTMLElement[]>([])
const isDraggingFolder = ref(false)
const drag = { active: false, pending: null as ReturnType<typeof setTimeout> | null, startX: 0, startY: 0, index: -1, suppressClick: false }

const preventScroll = (e: TouchEvent) => {
  if (drag.active) e.preventDefault()
}

const updateOver = (y: number) => {
  folderItemRefs.value.forEach((el, i) => {
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (y >= rect.top && y <= rect.bottom) dragOverIndex.value = i
  })
}

const beginDrag = (index: number) => {
  drag.active = true
  drag.suppressClick = true
  isDraggingFolder.value = true
  dragIndex.value = index
  dragOverIndex.value = index
  document.addEventListener('touchmove', preventScroll, { passive: false })
}

const onDocPointerMove = (e: PointerEvent) => {
  if (drag.pending) {
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > MOVE_TOLERANCE) cancelPending()
    return
  }
  if (!drag.active && drag.index >= 0 && Math.abs(e.clientY - drag.startY) > 4) beginDrag(drag.index)
  if (drag.active) updateOver(e.clientY)
}

const onDocPointerUp = async () => {
  const wasActive = drag.active
  const from = dragIndex.value
  const to = dragOverIndex.value
  endDrag()
  if (wasActive && from !== null && to !== null && from !== to) await moveFolder(from, to)
  // The click that follows a drag release must not navigate.
  setTimeout(() => (drag.suppressClick = false), 350)
}

function cancelPending() {
  if (drag.pending) clearTimeout(drag.pending)
  drag.pending = null
  endDrag()
}

function endDrag() {
  if (drag.pending) clearTimeout(drag.pending)
  drag.pending = null
  drag.active = false
  drag.index = -1
  isDraggingFolder.value = false
  dragIndex.value = null
  dragOverIndex.value = null
  document.removeEventListener('pointermove', onDocPointerMove)
  document.removeEventListener('pointerup', onDocPointerUp)
  document.removeEventListener('pointercancel', endDrag)
  document.removeEventListener('touchmove', preventScroll)
}

const trackPointer = (e: PointerEvent, index: number) => {
  drag.startX = e.clientX
  drag.startY = e.clientY
  drag.index = index
  document.addEventListener('pointermove', onDocPointerMove)
  document.addEventListener('pointerup', onDocPointerUp)
  document.addEventListener('pointercancel', endDrag)
}

/** Mouse / pen: drag starts from the handle. */
const onHandlePointerDown = (e: PointerEvent, index: number) => {
  if (e.pointerType === 'touch' || e.button !== 0) return
  e.preventDefault()
  trackPointer(e, index)
}

/** Touch: a 300ms press without movement picks the row up; moving earlier scrolls the list. */
const onRowPointerDown = (e: PointerEvent, index: number) => {
  if (e.pointerType !== 'touch' || renamingUuid.value) return
  if ((e.target as HTMLElement).closest('button, input')) return
  trackPointer(e, index)
  drag.index = -1 // no drag until the long-press fires
  drag.pending = setTimeout(() => {
    drag.pending = null
    tap()
    beginDrag(index)
  }, LONG_PRESS_MS)
}

const onRowContextMenu = (e: Event) => {
  // Android long-press opens the link context menu; it is the reorder gesture here.
  if (drag.active || drag.pending) e.preventDefault()
}

const onFolderLinkClick = (e: MouseEvent) => {
  if (drag.suppressClick || isDraggingFolder.value) {
    e.preventDefault()
    return
  }
  close()
}

const moveFolder = async (from: number, to: number) => {
  const folders = [...folderStore.customFolders]
  const [moved] = folders.splice(from, 1)
  folders.splice(to, 0, moved!)
  const reordered = folders.map((f, i) => ({ uuid: f.uuid, order: i + 1 }))
  reordered.forEach(({ uuid, order }) => {
    const f = folderStore.folders.find((x) => x.uuid === uuid)
    if (f) f.order = order
  })
  await reorderFolders(reordered)
}
</script>

<template>
  <!-- In place from lg up (sidebar precedes the content in tab order); in <body> as a drawer. -->
  <Teleport to="body" :disabled="!isDrawer">
    <Transition name="fade">
      <div v-if="isDrawer && ui.sidebarOpen" class="fixed inset-0 z-drawer bg-scrim" aria-hidden="true" @click="close" />
    </Transition>

    <Transition :name="isDrawer ? 'slide-left' : undefined">
      <div
        v-if="visible"
        id="app-sidebar"
        ref="panelRef"
        :role="isDrawer ? 'dialog' : undefined"
        :aria-modal="isDrawer ? 'true' : undefined"
        :aria-label="isDrawer ? 'menu' : undefined"
        :inert="!isDrawer && ui.sidebarCollapsed ? true : undefined"
        class="fixed top-0 left-0 flex h-dvh flex-col bg-bg pt-5 pb-4"
        :class="
          isDrawer
            ? 'z-drawer w-64 shadow-xl'
            : ['z-sticky w-56 border-r border-line transition-transform duration-slow ease-standard', ui.sidebarCollapsed ? '-translate-x-full' : '']
        "
      >
        <div class="mb-5 flex items-center justify-between gap-2 pr-2 pl-5">
          <NuxtLink to="/" class="flex min-w-0 items-center rounded-sm text-ink focus-ring" aria-label="minimal list, notes" @click="close">
            <AppLogo variant="wordmark" :size="18" />
          </NuxtLink>
          <AppButton
            v-if="!isDrawer"
            ref="collapseBtnRef"
            variant="ghost"
            size="sm"
            icon
            aria-label="collapse sidebar"
            title="collapse sidebar ( [ )"
            @click="ui.setCollapsed(true)"
          >
            <Icon name="uil:angle-double-left" class="text-base" />
          </AppButton>
        </div>

        <nav class="flex min-h-0 flex-1 flex-col" aria-label="main">
          <div class="flex-1 overflow-y-auto overscroll-contain px-3">
            <!-- System views -->
            <ul class="space-y-0.5">
              <li v-for="view in systemViews" :key="view.key">
                <NuxtLink :to="view.to" :class="rowClass(view.active)" :aria-current="view.active ? 'page' : undefined" @click="close">
                  <Icon :name="view.icon" class="shrink-0 text-base" aria-hidden="true" />
                  <span class="truncate">{{ view.name }}</span>
                  <span v-if="showNoteCount && view.count" :class="countClass" :aria-label="noteCountLabel(view.count)">{{ view.count }}</span>
                </NuxtLink>
              </li>
            </ul>

            <!-- Custom folders -->
            <p id="sidebar-folders-label" class="mt-5 mb-1 px-3 text-2xs text-ink-subtle lowercase">folders</p>
            <ul aria-labelledby="sidebar-folders-label" class="space-y-0.5">
              <li
                v-for="(folder, index) in folderStore.customFolders"
                :key="folder.uuid"
                :ref="
                  (el) => {
                    if (el) folderItemRefs[index] = el as HTMLElement
                  }
                "
                class="relative rounded-md select-none [-webkit-touch-callout:none]"
                :class="[dragIndex === index ? 'bg-ink/5 opacity-60' : '', isDraggingFolder ? 'cursor-grabbing' : '']"
                @pointerdown="onRowPointerDown($event, index)"
                @contextmenu="onRowContextMenu"
              >
                <div
                  v-if="dragOverIndex === index && dragIndex !== null && dragIndex !== index"
                  class="absolute inset-x-2 h-0.5 rounded bg-accent"
                  :class="dragIndex > index ? '-top-px' : '-bottom-px'"
                  aria-hidden="true"
                />

                <!-- Rename mode -->
                <div v-if="renamingUuid === folder.uuid" class="px-1 py-1">
                  <input
                    :id="`rename-${folder.uuid}`"
                    v-model="renameValue"
                    :aria-label="`rename folder ${folder.name}`"
                    class="h-9 w-full rounded-md border border-line bg-surface-sunken px-2.5 text-body text-ink focus-ring-inset"
                    maxlength="50"
                    @keydown.enter="submitRename(folder.uuid)"
                    @keydown.esc.stop="cancelRename"
                    @blur="submitRename(folder.uuid)"
                  >
                  <p v-if="renameError" class="mt-1 px-1 text-meta text-danger-ink lowercase" role="alert">{{ renameError }}</p>
                </div>

                <!-- Normal mode -->
                <div v-else :class="rowClass(route.query.folder === folder.uuid)" class="pr-1">
                  <span class="relative z-1 flex size-4 shrink-0 items-center justify-center">
                    <Icon name="uil:folder" class="text-base group-hover:[@media(hover:hover)]:invisible" aria-hidden="true" />
                    <span
                      class="invisible absolute -inset-1 flex cursor-grab items-center justify-center rounded-sm text-ink-subtle hover:text-ink group-hover:[@media(hover:hover)]:visible"
                      title="drag to reorder"
                      aria-hidden="true"
                      @pointerdown="onHandlePointerDown($event, index)"
                    >
                      <Icon name="uil:draggabledots" class="text-base" />
                    </span>
                  </span>
                  <span
                    v-if="folderStore.isPendingFolder(folder.uuid)"
                    class="min-w-0 flex-1 truncate text-ink-subtle normal-case"
                    :title="`${folder.name} (waiting to sync)`"
                  >
                    {{ folder.name }}
                  </span>
                  <NuxtLink
                    v-else
                    :to="`/?folder=${folder.uuid}`"
                    draggable="false"
                    class="min-w-0 flex-1 truncate rounded-sm py-2 normal-case focus-ring-inset after:absolute after:inset-0 after:content-['']"
                    :title="folder.name"
                    :aria-current="route.query.folder === folder.uuid ? 'page' : undefined"
                    @click="onFolderLinkClick"
                  >
                    {{ folder.name }}
                  </NuxtLink>
                  <span
                    v-if="folderStore.isPendingFolder(folder.uuid) || folderStore.hasPendingRename(folder.uuid)"
                    class="shrink-0 text-2xs text-ink-subtle"
                    title="waiting to sync"
                  >
                    pending
                  </span>
                  <span v-if="showNoteCount && folder.note_count" :class="countClass" :aria-label="noteCountLabel(folder.note_count)">{{
                    folder.note_count
                  }}</span>
                  <button
                    :id="`folder-menu-btn-${folder.uuid}`"
                    type="button"
                    class="relative z-1 -my-1 flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-sm text-ink-subtle opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-ink/10 hover:text-ink focus-visible:opacity-100 focus-ring-inset pointer-coarse:size-9 [@media(hover:none)]:opacity-100"
                    :class="[menuFor === folder.uuid ? 'bg-ink/10 text-ink opacity-100' : '', showNoteCount && folder.note_count ? '' : 'ml-auto']"
                    :aria-label="`folder actions: ${folder.name}`"
                    aria-haspopup="menu"
                    :aria-expanded="menuFor === folder.uuid"
                    :aria-controls="menuFor === folder.uuid ? 'folder-menu' : undefined"
                    @click="openMenu(folder, $event)"
                  >
                    <Icon name="uil:ellipsis-h" class="text-base" />
                  </button>
                </div>
              </li>
            </ul>

            <!-- New folder -->
            <div class="mt-0.5">
              <form v-if="addingFolder" class="px-1 py-1" @submit.prevent="submitCreate">
                <input
                  ref="newFolderInput"
                  v-model="newFolderName"
                  placeholder="folder name"
                  aria-label="new folder name"
                  maxlength="50"
                  enterkeyhint="done"
                  class="h-9 w-full rounded-md border border-line bg-surface-sunken px-2.5 text-body text-ink placeholder:text-ink-faint focus-ring-inset"
                  :disabled="creating"
                  @keydown.esc.stop="cancelAdd()"
                  @blur="onAddBlur"
                >
                <p v-if="createError" class="mt-1 px-1 text-meta text-danger-ink lowercase" role="alert">{{ createError }}</p>
              </form>
              <button
                v-else
                ref="addFolderBtn"
                type="button"
                class="flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-3 text-body text-ink-subtle lowercase transition-colors hover:bg-ink/5 hover:text-ink focus-ring-inset pointer-coarse:min-h-11"
                @click="startAdd"
              >
                <Icon name="uil:plus" class="shrink-0 text-base" aria-hidden="true" />
                new folder
              </button>
            </div>

            <div class="my-3 border-t border-line" />

            <ul class="space-y-0.5">
              <li>
                <NuxtLink to="/archive" :class="rowClass(route.path === '/archive')" :aria-current="route.path === '/archive' ? 'page' : undefined" @click="close">
                  <Icon name="uil:archive" class="shrink-0 text-base" aria-hidden="true" />
                  <span>archive</span>
                  <span v-if="showNoteCount && folderStore.archiveCount" :class="countClass" :aria-label="noteCountLabel(folderStore.archiveCount)">{{
                    folderStore.archiveCount
                  }}</span>
                </NuxtLink>
              </li>
              <li>
                <NuxtLink
                  to="/trash"
                  :class="[rowClass(route.path === '/trash'), route.path === '/trash' ? '' : 'text-ink-subtle']"
                  :aria-current="route.path === '/trash' ? 'page' : undefined"
                  @click="close"
                >
                  <Icon name="uil:trash-alt" class="shrink-0 text-base" aria-hidden="true" />
                  <span>trash</span>
                  <span v-if="showNoteCount && folderStore.trashCount" :class="countClass" :aria-label="noteCountLabel(folderStore.trashCount)">{{
                    folderStore.trashCount
                  }}</span>
                </NuxtLink>
              </li>
            </ul>
          </div>

          <ul class="space-y-0.5 border-t border-line px-3 pt-3">
            <li>
              <NuxtLink to="/settings" :class="rowClass(route.path === '/settings')" :aria-current="route.path === '/settings' ? 'page' : undefined" @click="close">
                <Icon name="uil:setting" class="shrink-0 text-base" aria-hidden="true" />
                <span>settings</span>
              </NuxtLink>
            </li>
            <li v-if="authStore.isAdmin">
              <NuxtLink
                to="/admin"
                :class="rowClass(route.path === '/admin')"
                :aria-current="route.path === '/admin' ? 'page' : undefined"
                @click="close"
              >
                <Icon name="uil:shield-check" class="shrink-0 text-base" aria-hidden="true" />
                <span>admin</span>
              </NuxtLink>
              <ul v-if="route.path.startsWith('/admin')" class="mt-0.5 space-y-0.5" aria-label="admin">
                <li v-for="l in adminLinks.slice(1)" :key="l.to">
                  <NuxtLink
                    :to="l.to"
                    :class="rowClass(isAdminLinkActive(l))"
                    class="pl-9.5"
                    :aria-current="isAdminLinkActive(l) ? 'page' : undefined"
                    @click="close"
                  >
                    <span>{{ l.label }}</span>
                  </NuxtLink>
                </li>
              </ul>
            </li>
          </ul>
        </nav>

        <!-- Folder actions menu (fixed, so the scrolling list doesn't clip it) -->
        <div
          v-if="menuFolder"
          id="folder-menu"
          ref="menuRef"
          role="menu"
          :aria-label="`actions for ${menuFolder.name}`"
          class="fixed z-modal rounded-md border border-line bg-surface p-1 shadow-xl"
          :style="{ top: `${menuPos.top}px`, left: `${menuPos.left}px`, width: `${MENU_WIDTH}px` }"
          @keydown="onMenuKeydown"
        >
          <button
            role="menuitem"
            type="button"
            tabindex="-1"
            class="flex h-9 w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 text-body text-ink lowercase hover:bg-ink/10 focus-ring-inset"
            @click="menuAction('rename')"
          >
            <Icon name="uil:pen" class="text-sm text-ink-subtle" aria-hidden="true" /> rename
          </button>
          <button
            v-if="!folderStore.isPendingFolder(menuFolder.uuid)"
            role="menuitem"
            type="button"
            tabindex="-1"
            :disabled="!canArchive(menuFolder)"
            :title="canArchive(menuFolder) ? undefined : 'go online to archive'"
            class="flex h-9 w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 text-body text-ink lowercase hover:bg-ink/10 focus-ring-inset disabled:cursor-not-allowed disabled:opacity-50"
            @click="menuAction('archive')"
          >
            <Icon name="uil:archive" class="text-sm text-ink-subtle" aria-hidden="true" /> archive
          </button>
          <button
            role="menuitem"
            type="button"
            tabindex="-1"
            :disabled="!canDelete(menuFolder)"
            :title="canDelete(menuFolder) ? undefined : OFFLINE_DELETE_MESSAGE"
            class="flex h-9 w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 text-body text-danger-ink lowercase hover:bg-danger/15 focus-ring-inset disabled:cursor-not-allowed disabled:opacity-50"
            @click="menuAction('delete')"
          >
            <Icon name="uil:trash-alt" class="text-sm" aria-hidden="true" /> delete
          </button>
        </div>
      </div>
    </Transition>

    <!-- Delete folder confirmation -->
    <ConfirmDialog
      v-if="deletingFolder"
      :model-value="!!deletingFolder"
      title="delete this folder?"
      :message="
        deletingFolder.note_count
          ? `its ${noteCountLabel(deletingFolder.note_count)} move to notes. the folder is removed.`
          : 'the folder is removed. it has no notes.'
      "
      confirm-text="delete folder"
      @update:model-value="deletingFolder = null"
      @confirm="confirmDelete"
    />

    <!-- Archive folder confirmation -->
    <ConfirmDialog
      v-if="archivingFolder"
      :model-value="!!archivingFolder"
      title="archive this folder?"
      :message="`the folder and its ${noteCountLabel(archivingFolder.note_count)} move to archive. you can unarchive them there.`"
      confirm-text="archive"
      tone="default"
      @update:model-value="archivingFolder = null"
      @confirm="confirmArchive"
    />
  </Teleport>
</template>

<style>
/* Sidebar toggles (aria-controls="app-sidebar") are only needed from lg up when the sidebar is collapsed. */
@media (min-width: 1024px) {
  html[data-sidebar='expanded'] button[aria-controls='app-sidebar'] {
    display: none;
  }
}
</style>
