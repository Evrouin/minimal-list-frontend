<script setup lang="ts">
/**
 * TodoCard: one note in the masonry grid (also supports inline editing via `todo.editing`).
 *
 * Props (original): todo, pinned, selected, showCheckbox, multiSelectMode, editImagePreview?,
 *   isTaskFolder?, draggable?, crossFolder?, folderName?
 * Props (added, optional):
 *   showHandle?: boolean       mobile drag handle (below lg). Default: `!todo.deleted && draggable`.
 *                              Always hidden while multiSelectMode. Pass false for single-card sections.
 *   showStatusTime?: boolean   trash/archive: show "deleted 3d ago" / "archived 3d ago" (from updated_at).
 * Emits: unchanged (click, toggle-pin, request-delete, restore, toggle-completion, request-archive,
 *   request-move, save, cancel, toggle-select, start-hover, end-hover, start-long-press,
 *   end-long-press, set-editor-ref, image-select, expand, remove-audio, audio-interact).
 *
 * Behavior:
 * - Root is keyboard reachable (tabindex 0, role article); Enter/Space emit `click`.
 * - Action toolbar is an overlay at the bottom-right, shown on hover and focus-within; it takes no
 *   layout width. Task cards keep an always-visible complete button next to the title.
 * - Selection checkbox: on hover-capable devices it is always rendered and revealed on hover/focus;
 *   on touch it shows only with showCheckbox / multiSelectMode (long-press).
 * - Body is clamped to 15 lines with a fade only when it overflows.
 * - Footer meta: reminder time (absolute, "overdue · …" / "snoozed · …"), recurrence, folder and
 *   archived chips (crossFolder), status time (showStatusTime). The row is omitted when empty.
 */
import type { Todo } from '@/types'
import { formatReminderTime } from '~/utils/reminderTime'

const props = withDefaults(
  defineProps<{
    todo: Todo
    pinned: boolean
    selected: boolean
    showCheckbox: boolean
    multiSelectMode: boolean
    editImagePreview?: string
    isTaskFolder?: boolean
    draggable?: boolean
    /** Cross-folder view (search): show the folder badge and an archived hint. */
    crossFolder?: boolean
    folderName?: string
    showHandle?: boolean
    showStatusTime?: boolean
  }>(),
  { showHandle: undefined, editImagePreview: undefined, folderName: undefined },
)

const emit = defineEmits<{
  'click': []
  'toggle-pin': []
  'request-delete': []
  'restore': []
  'toggle-completion': []
  'request-archive': []
  'request-move': []
  'save': []
  'cancel': []
  'toggle-select': []
  'start-hover': []
  'end-hover': []
  'start-long-press': []
  'end-long-press': []
  'set-editor-ref': [el: { focus: () => void }]
  'image-select': [e: Event]
  'expand': []
  'remove-audio': []
  'audio-interact': [value: boolean]
}>()

const { now, timeAgo } = useTimeAgo()
const { onImageError } = useMediaFallback()
const showPreview = ref(false)
const wasDragged = ref(false)
const onImgMouseDown = () => {
  wasDragged.value = false
}
const onImgMouseMove = () => {
  wasDragged.value = true
}
const onImgClick = (e: Event) => {
  if (wasDragged.value || props.multiSelectMode) return
  e.stopPropagation()
  showPreview.value = true
}

const noteColors = useNoteColors()
const colors = computed(() => noteColors.value[props.todo.color] || noteColors.value.default)

const canHover = globalThis.matchMedia?.('(hover: hover)').matches ?? false

const isSnoozed = computed(() => !!props.todo.snoozed_until && new Date(props.todo.snoozed_until).getTime() > now.value)

const isOverdue = computed(() => {
  if (!props.todo.reminder_at || props.todo.completed || isSnoozed.value) return false
  return new Date(props.todo.reminder_at).getTime() <= now.value
})

const onEditorRef = (el: unknown) => {
  if (el) emit('set-editor-ref', el as { focus: () => void })
}

const showComplete = computed(() => props.isTaskFolder || !!props.todo.reminder_at)
const isInactive = computed(() => props.todo.deleted || props.todo.is_archived)

const handleVisible = computed(() => {
  if (props.multiSelectMode || props.todo.editing) return false
  return props.showHandle ?? (!props.todo.deleted && props.draggable !== false)
})

const reminderMeta = computed(() => {
  const t = props.todo
  if (!t.reminder_at) return null
  const at = new Date(now.value)
  if (isSnoozed.value) {
    return { tone: 'text-ink-muted', text: `snoozed · ${formatReminderTime(t.snoozed_until!, at).replace(/^today /, '')}` }
  }
  const time = formatReminderTime(t.reminder_at, at)
  if (t.completed || isInactive.value) return { tone: 'text-ink-subtle', text: time }
  if (isOverdue.value) return { tone: 'text-danger-ink', text: `overdue · ${time}` }
  return { tone: 'text-warning', text: time }
})

const recurrence = computed(() => (props.todo.recurrence_rule && props.todo.recurrence_rule !== 'none' ? props.todo.recurrence_rule : ''))

const statusTime = computed(() => {
  if (!props.showStatusTime || !isInactive.value || !props.todo.updated_at) return ''
  return `${props.todo.deleted ? 'deleted' : 'archived'} ${timeAgo(props.todo.updated_at)} ago`
})

const showFolderChip = computed(() => !!props.crossFolder && !!props.folderName)
const showArchivedChip = computed(() => !!props.crossFolder && !!props.todo.is_archived)
const hasMeta = computed(() => !!reminderMeta.value || !!statusTime.value || showFolderChip.value || showArchivedChip.value)

// Body clamp: 15 lines (max-h-60 at leading-4), fade only when content is cut
const bodyRef = ref<HTMLElement>()
const { overflows: bodyOverflows, measure: measureBody } = useClampOverflow(bodyRef)
watch(
  () => props.todo.body,
  () => nextTick(measureBody),
)

const renderCheckbox = computed(() => !props.todo.editing && (props.multiSelectMode || props.showCheckbox || canHover))
const checkboxRevealed = computed(() => props.multiSelectMode || props.showCheckbox || props.selected)

const ringClasses = computed(() => {
  if (props.selected) return 'ring-2 ring-accent ring-offset-2 ring-offset-bg'
  if (isOverdue.value && !props.todo.editing) return 'ring-1 ring-danger/40 hover:shadow-lg'
  return colors.value.hover
})

const cardClasses = computed(() => [
  'flex w-full flex-col gap-1.5 rounded-lg border border-ink/5 p-4 shadow-md md:p-5',
  colors.value.bg,
  'transition-[box-shadow,opacity] duration-base',
  ringClasses.value,
  props.todo.completed && !props.todo.editing && 'opacity-70',
  props.crossFolder && isInactive.value && 'opacity-70',
])

const actionBtn =
  'grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-sm text-ink-subtle transition-colors hover:bg-ink/10 hover:text-ink focus-ring'

type ActionEvent = 'toggle-pin' | 'request-delete' | 'request-archive' | 'request-move' | 'toggle-completion' | 'restore'
type Action = { key: string; icon: string; label: string; event: ActionEvent; pressed?: boolean; active?: boolean }
const actions = computed<Action[]>(() => {
  const t = props.todo
  if (t.deleted || t.is_archived) {
    const list: Action[] = [
      t.is_archived
        ? { key: 'restore', icon: 'uil:archive-alt', label: 'unarchive', event: 'restore' }
        : { key: 'restore', icon: 'uil:redo', label: 'restore', event: 'restore' },
    ]
    if (!t.is_archived) list.push({ key: 'delete', icon: 'uil:trash', label: 'delete forever', event: 'request-delete' })
    return list
  }
  const list: Action[] = [
    { key: 'pin', icon: props.pinned ? 'uil:bookmark-full' : 'uil:bookmark', label: props.pinned ? 'unpin' : 'pin', event: 'toggle-pin', pressed: props.pinned, active: props.pinned },
    { key: 'delete', icon: 'uil:trash', label: 'move to trash', event: 'request-delete' },
    { key: 'archive', icon: 'uil:archive', label: 'archive', event: 'request-archive' },
  ]
  if (!t.editing) list.push({ key: 'move', icon: 'uil:folder', label: 'move to folder', event: 'request-move' })
  if (showComplete.value && !props.isTaskFolder) {
    list.push({ key: 'complete', icon: t.completed ? 'uil:check-circle' : 'uil:circle', label: t.completed ? 'mark as incomplete' : 'mark as complete', event: 'toggle-completion' })
  }
  return list
})

const runAction = (a: Action) => (emit as unknown as (e: ActionEvent) => void)(a.event)

const onCardKey = (e: KeyboardEvent) => {
  if (props.todo.editing || e.target !== e.currentTarget) return
  e.preventDefault()
  emit('click')
}

const imageBleed = '-mx-4 -mt-4 mb-1 block h-32 w-[calc(100%+2rem)] max-w-none rounded-t-[calc(var(--radius-md)-1px)] object-cover md:-mx-5 md:-mt-5 md:w-[calc(100%+2.5rem)]'
</script>

<template>
  <div
    :class="cardClasses"
    class="todo-card group/card relative cursor-pointer focus-ring"
    :tabindex="todo.editing ? undefined : 0"
    :role="todo.editing ? undefined : 'article'"
    :aria-label="todo.editing ? undefined : todo.title || 'untitled note'"
    @click="emit('click')"
    @keydown.enter="onCardKey"
    @keydown.space="onCardKey"
    @mouseenter="!todo.editing && emit('start-hover')"
    @mouseleave="!todo.editing && emit('end-hover')"
    @touchstart="!todo.editing && emit('start-long-press')"
    @touchend="(e: TouchEvent) => { if (!(e.target as HTMLElement).closest('[data-audio-player]')) emit('end-long-press') }"
    @touchmove="(e: TouchEvent) => { if (!(e.target as HTMLElement).closest('[data-audio-player]')) emit('end-long-press') }"
  >
    <button
      v-if="renderCheckbox"
      type="button"
      role="checkbox"
      :aria-checked="selected"
      :aria-label="`select ${todo.title || 'untitled note'}`"
      class="absolute -top-2 -left-2 z-2 grid size-6 cursor-pointer place-items-center rounded-full border-2 text-xs transition-opacity focus-ring before:absolute before:-inset-2 before:content-['']"
      :class="[
        selected ? 'border-accent bg-accent text-bg' : 'border-ink-muted bg-bg',
        !checkboxRevealed && 'pointer-events-none opacity-0 group-focus-within/card:pointer-events-auto group-focus-within/card:opacity-100 group-hover/card:pointer-events-auto group-hover/card:opacity-100',
      ]"
      @click.stop="emit('toggle-select')"
    >
      <Icon v-if="selected" name="uil:check" />
    </button>
    <img
      v-if="!todo.editing && (todo.thumbnail || todo.image)"
      alt=""
      :src="todo.thumbnail || todo.image"
      loading="lazy"
      decoding="async"
      :class="imageBleed"
      class="cursor-zoom-in"
      @click="onImgClick"
      @mousedown="onImgMouseDown"
      @mousemove="onImgMouseMove"
      @error="onImageError"
    >
    <img
      v-if="todo.editing && (editImagePreview || todo.thumbnail || todo.image)"
      alt=""
      :src="editImagePreview || todo.thumbnail || todo.image"
      decoding="async"
      :class="imageBleed"
      @error="onImageError"
    >
    <ModalOverlay :show="showPreview" backdrop-class="bg-black/80" @click="showPreview = false">
      <button class="absolute top-4 right-4 flex cursor-pointer text-2xl text-[#fff]/75 hover:text-[#fff] focus-ring" aria-label="close" @click.stop="showPreview = false">
        <Icon name="uil:times" />
      </button>
      <img alt="" :src="todo.image" class="max-h-[90vh] max-w-[90vw] rounded-lg object-contain" @click.stop @error="onImageError" >
    </ModalOverlay>

    <div class="flex w-full items-start gap-2">
      <span
        v-if="!todo.editing"
        class="min-w-0 flex-1 text-title font-bold break-words text-ink"
        :class="todo.completed && 'line-through decoration-ink/40'"
      >
        {{ todo.title }}
      </span>
      <!-- eslint-disable vue/no-mutating-props -->
      <input
        v-if="todo.editing"
        v-model="todo.title"
        aria-label="title"
        class="min-w-0 flex-1 border-b border-ink/20 bg-transparent text-title font-bold text-ink focus-underline"
        @keydown.enter="emit('save')"
        @click.stop
      >
      <!-- eslint-enable vue/no-mutating-props -->
      <!-- Inline edit: actions stay in the title row, always visible -->
      <div v-if="todo.editing" class="-my-1 flex shrink-0 items-center" @click.stop>
        <button
          v-for="a in actions"
          :key="a.key"
          type="button"
          :class="[actionBtn, a.active && 'text-accent-ink']"
          :title="a.label"
          :aria-label="a.label"
          :aria-pressed="a.pressed"
          @click="runAction(a)"
        >
          <Icon :name="a.icon" />
        </button>
      </div>
      <!-- Task cards: complete button always visible -->
      <button
        v-if="isTaskFolder && !isInactive"
        type="button"
        class="-m-1.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-base transition-colors hover:bg-ink/10 focus-ring"
        :class="todo.completed ? 'text-success' : 'text-ink-subtle hover:text-ink'"
        :title="todo.completed ? 'mark as incomplete' : 'mark as complete'"
        :aria-label="todo.completed ? 'mark as incomplete' : 'mark as complete'"
        @click.stop="emit('toggle-completion')"
      >
        <Icon :name="todo.completed ? 'uil:check-circle' : 'uil:circle'" />
      </button>
    </div>

    <!-- Hover / focus toolbar: overlay, takes no layout space -->
    <div
      v-if="!todo.editing && !multiSelectMode"
      class="pointer-events-none absolute right-2 bottom-2 z-1 flex items-center rounded-md p-0.5 opacity-0 transition-opacity group-focus-within/card:pointer-events-auto group-focus-within/card:opacity-100 group-hover/card:pointer-events-auto group-hover/card:opacity-100"
      :class="colors.bg"
      @click.stop
    >
      <button
        v-for="a in actions"
        :key="a.key"
        type="button"
        :class="[actionBtn, a.active && 'text-accent-ink']"
        :title="a.label"
        :aria-label="a.label"
        :aria-pressed="a.pressed"
        @click="runAction(a)"
      >
        <Icon :name="a.icon" />
      </button>
    </div>

    <!-- eslint-disable vue/no-v-html -->
    <div
      v-if="!todo.editing"
      ref="bodyRef"
      class="note-prose max-h-60 overflow-hidden text-xs leading-4 text-wrap wrap-break-word text-ink"
      :class="bodyOverflows && '[mask-image:linear-gradient(to_bottom,#000_70%,transparent)]'"
      v-html="todo.body"
    />
    <!-- eslint-enable vue/no-v-html -->
    <div v-if="!todo.editing && todo.link_previews?.length" class="flex flex-col gap-1">
      <LinkPreviewCard v-for="lp in todo.link_previews" :key="lp.url" :preview="lp" />
    </div>
    <AudioPlayer v-if="!todo.editing && todo.audio" :src="todo.audio" @audio-interact="(v: boolean) => emit('audio-interact', v)" />

    <div
      v-if="!todo.editing && (hasMeta || handleVisible)"
      class="mt-auto flex items-center gap-2 pt-1.5"
      :class="!hasMeta && 'lg:hidden'"
    >
      <div v-if="hasMeta" class="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-ink-subtle">
        <span v-if="reminderMeta" class="inline-flex items-center gap-1" :class="reminderMeta.tone">
          <Icon name="uil:bell" class="shrink-0 text-xs" />
          {{ reminderMeta.text }}
        </span>
        <span v-if="reminderMeta && recurrence" class="inline-flex items-center gap-1">
          <Icon name="uil:repeat" class="shrink-0 text-xs" />
          {{ recurrence }}
        </span>
        <span v-if="statusTime">{{ statusTime }}</span>
        <span
          v-if="showFolderChip"
          class="inline-flex max-w-32 items-center gap-1 rounded-sm bg-ink/5 px-1.5 py-0.5 text-ink-muted"
          :title="`folder: ${folderName}`"
        >
          <Icon name="uil:folder" class="shrink-0 text-xs" />
          <span class="truncate">{{ folderName }}</span>
        </span>
        <span v-if="showArchivedChip" class="inline-flex items-center gap-1 rounded-sm bg-ink/5 px-1.5 py-0.5 text-ink-muted">
          <Icon name="uil:archive" class="shrink-0 text-xs" />
          archived
        </span>
      </div>
      <div
        v-if="handleVisible"
        class="drag-handle -my-3 -mr-3 ml-auto grid size-10 shrink-0 cursor-grab place-items-center text-ink-faint active:cursor-grabbing lg:hidden"
        aria-hidden="true"
        @click.stop
      >
        <Icon name="uil:draggabledots" class="text-base" />
      </div>
    </div>

    <div v-if="todo.editing" @click.stop>
      <!-- eslint-disable vue/no-mutating-props -->
      <LazyTiptapEditor
        :ref="onEditorRef"
        v-model="todo.body"
        placeholder="body"
        @submit="emit('save')"
      />
      <!-- eslint-enable vue/no-mutating-props -->
      <AudioPlayer v-if="todo.audio" :src="todo.audio" removable @remove="emit('remove-audio')" />
      <div class="mt-1 flex items-center justify-between">
        <!-- eslint-disable vue/no-mutating-props -->
        <ColorPicker v-model="todo.color" />
        <!-- eslint-enable vue/no-mutating-props -->
        <div class="flex items-center gap-1">
          <!-- eslint-disable vue/no-mutating-props -->
          <ReminderPicker v-model="todo.reminder_at" v-model:recurrence="todo.recurrence_rule" sm />
          <!-- eslint-enable vue/no-mutating-props -->
          <label :class="actionBtn" class="focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent" title="add image">
            <Icon name="uil:image" />
            <input type="file" accept="image/*" class="sr-only" aria-label="add image" @change="(e: Event) => emit('image-select', e)" >
          </label>
          <button type="button" :class="actionBtn" title="expand editor" aria-label="expand editor" @click="emit('expand')">
            <Icon name="uil:expand-arrows-alt" />
          </button>
          <button type="button" class="cursor-pointer rounded-md px-2 py-1 text-xs text-ink-subtle transition-colors hover:text-ink focus-ring" @click="emit('cancel')">
            cancel
          </button>
          <button type="button" class="cursor-pointer rounded-md px-2 py-1 text-xs text-ink-subtle transition-colors hover:text-ink focus-ring" @click="emit('save')">
            save
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
