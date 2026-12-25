<script setup lang="ts">
import type { Todo } from '@/types'

const props = defineProps<{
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
}>()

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

const isOverdue = computed(() => {
  if (!props.todo.reminder_at || props.todo.completed) return false
  if (props.todo.snoozed_until && new Date(props.todo.snoozed_until).getTime() > now.value) return false
  return new Date(props.todo.reminder_at).getTime() <= now.value
})

const onEditorRef = (el: unknown) => {
  if (el) emit('set-editor-ref', el as { focus: () => void })
}

const showComplete = computed(() => props.isTaskFolder || !!props.todo.reminder_at)

const cardClasses = computed(() => [
  props.todo.editing
    ? 'p-5 rounded-lg shadow-md flex flex-col gap-2 w-full'
    : 'p-5 rounded-lg shadow-md flex flex-col gap-2 w-full min-h-30 max-h-75 lg:min-h-0 lg:max-h-100',
  colors.value.bg,
  colors.value.hover,
  'transition-colors duration-base',
  (props.todo.completed || props.todo.deleted || props.todo.is_archived) && 'opacity-50',
  isOverdue.value && !props.todo.editing && 'ring-1 ring-red-500/30',
])
</script>

<template>
  <div
    :class="[...cardClasses, selected && 'ring-2 ring-blue-400']"
    class="todo-card group relative cursor-pointer"
    @click="emit('click')"
    @mouseenter="!todo.editing && emit('start-hover')"
    @mouseleave="!todo.editing && emit('end-hover')"
    @touchstart="!todo.editing && emit('start-long-press')"
    @touchend="(e: TouchEvent) => { if (!(e.target as HTMLElement).closest('[data-audio-player]')) emit('end-long-press') }"
    @touchmove="(e: TouchEvent) => { if (!(e.target as HTMLElement).closest('[data-audio-player]')) emit('end-long-press') }"
  >
    <button
      v-if="multiSelectMode || showCheckbox"
      class="absolute -top-2 -left-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white/60 bg-gray-800 text-xs"
      :class="selected ? 'border-blue-500 bg-blue-500' : ''"
      @click.stop="emit('toggle-select')"
    >
      <Icon v-if="selected" name="uil:check" class="text-white" />
    </button>
    <img
      v-if="!todo.editing && (todo.thumbnail || todo.image)"
      alt=""
      :src="todo.thumbnail || todo.image"
      loading="lazy"
      class="-mx-5 -mt-5 mb-1 block h-32 cursor-zoom-in rounded-t object-cover"
      style="width: calc(100% + 2.5rem); min-width: calc(100% + 2.5rem); max-width: none"
      @click="onImgClick"
      @mousedown="onImgMouseDown"
      @mousemove="onImgMouseMove"
      @error="onImageError"
    >
    <img
      v-if="todo.editing && (editImagePreview || todo.thumbnail || todo.image)"
      alt=""
      :src="editImagePreview || todo.thumbnail || todo.image"
      class="-mx-5 -mt-5 mb-1 block h-32 rounded-t object-cover"
      style="width: calc(100% + 2.5rem); min-width: calc(100% + 2.5rem); max-width: none"
      @error="onImageError"
    >
    <ModalOverlay :show="showPreview" backdrop-class="bg-black/80" @click="showPreview = false">
      <button class="absolute top-4 right-4 cursor-pointer text-2xl text-ink-subtle hover:text-white" aria-label="close" @click.stop="showPreview = false">
        <Icon name="uil:times" />
      </button>
      <img alt="" :src="todo.image" class="max-h-[90vh] max-w-[90vw] rounded-lg object-contain" @click.stop @error="onImageError" >
    </ModalOverlay>
    <div class="flex w-full items-center justify-between">
      <span v-if="!todo.editing" class="grow text-sm font-bold text-white lowercase">
        {{ todo.title }}
      </span>
      <!-- eslint-disable vue/no-mutating-props -->
      <input
        v-if="todo.editing"
        v-model="todo.title"
        class="grow border-b border-white/20 bg-transparent text-sm font-bold text-white lowercase focus-underline"
        @keydown.enter="emit('save')"
        @click.stop
      >
      <!-- eslint-enable vue/no-mutating-props -->
      <div class="flex items-center gap-1">
        <div
          class="pointer-events-none flex items-center gap-1 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100"
          :class="todo.editing && 'pointer-events-auto opacity-100'"
          @click.stop
        >
          <template v-if="!todo.deleted && !todo.is_archived">
            <button
              class="cursor-pointer rounded px-1 py-0.5 text-xs hover:text-gray-200"
              :class="pinned ? 'text-blue-400 hover:text-blue-300' : 'text-gray-400'"
              :title="pinned ? 'Unpin' : 'Pin'"
              :aria-pressed="pinned"
              @click="emit('toggle-pin')"
            >
              <Icon :name="pinned ? 'uil:bookmark-full' : 'uil:bookmark'" />
            </button>
            <button
              class="-mt-0.5 cursor-pointer rounded px-1 py-0.5 text-xs text-gray-400 hover:text-gray-200"
              :title="`Delete ${todo.title}`"
              @click="emit('request-delete')"
            >
              <Icon name="uil:trash" />
            </button>
            <button
              class="-mt-0.5 cursor-pointer rounded px-1 py-0.5 text-xs text-gray-400 hover:text-gray-200"
              title="Archive"
              @click="emit('request-archive')"
            >
              <Icon name="uil:archive" />
            </button>
            <button
              v-if="!todo.editing"
              class="-mt-0.5 cursor-pointer rounded px-1 py-0.5 text-xs text-gray-400 hover:text-gray-200"
              title="Move to folder"
              aria-label="Move to folder"
              @click="emit('request-move')"
            >
              <Icon name="uil:folder" />
            </button>
            <button
              v-if="showComplete && !isTaskFolder"
              class="mb-px cursor-pointer rounded px-1 py-0.5 text-xs text-gray-400 hover:text-gray-200"
              :title="todo.completed ? 'Mark as incomplete' : 'Mark as complete'"
              @click="emit('toggle-completion')"
            >
              <Icon :name="todo.completed ? 'uil:check-circle' : 'uil:circle'" />
            </button>
          </template>
          <template v-else>
            <button
              class="-mt-[2.5px] cursor-pointer rounded px-1 py-0.5 text-xs text-gray-400 hover:text-gray-200"
              :title="todo.is_archived ? 'Unarchive' : 'Restore'"
              @click="emit('restore')"
            >
              <Icon :name="todo.is_archived ? 'uil:archive-alt' : 'uil:redo'" />
            </button>
            <button
              v-if="!todo.is_archived"
              class="-mt-0.5 cursor-pointer rounded px-1 py-0.5 text-xs text-gray-400 hover:text-gray-200"
              title="Delete permanently"
              @click="emit('request-delete')"
            >
              <Icon name="uil:trash" />
            </button>
          </template>
        </div>
        <!-- Task cards: complete button always visible, outside the hover-only container (B-06) -->
        <button
          v-if="isTaskFolder && !todo.deleted && !todo.is_archived"
          class="mb-px cursor-pointer rounded px-1 py-0.5 text-xs text-gray-400 hover:text-gray-200"
          :title="todo.completed ? 'Mark as incomplete' : 'Mark as complete'"
          @click.stop="emit('toggle-completion')"
        >
          <Icon :name="todo.completed ? 'uil:check-circle' : 'uil:circle'" />
        </button>
      </div>
    </div>
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div v-if="!todo.editing" class="todo-body overflow-hidden text-xs text-wrap wrap-break-word text-white lowercase" v-html="todo.body" />
    <div v-if="!todo.editing && todo.link_previews?.length" class="flex flex-col gap-1">
      <LinkPreviewCard v-for="lp in todo.link_previews" :key="lp.url" :preview="lp" />
    </div>
    <AudioPlayer v-if="!todo.editing && todo.audio" :src="todo.audio" @audio-interact="(v: boolean) => emit('audio-interact', v)" />
    <div v-if="!todo.editing && now" class="flex items-center justify-between">
      <span class="text-xs text-ink-subtle">
        {{ timeAgo(todo.created_at) }}
        <template v-if="todo.reminder_at">
          ·
          <Icon
            name="uil:bell"
            class="inline text-xs"
            :class="new Date(todo.reminder_at).getTime() <= now ? 'text-red-400' : 'text-yellow-400'"
          />
          <span :class="new Date(todo.reminder_at).getTime() <= now ? 'text-red-400' : 'text-yellow-400'">
            {{ new Date(todo.reminder_at).getTime() <= now ? 'overdue' : `in ${timeAgo(todo.reminder_at, true)}` }}
          </span>
          <span v-if="todo.recurrence_rule && todo.recurrence_rule !== 'none'" class="text-ink-subtle">
            ·
            <Icon name="uil:repeat" class="inline text-xs" />
            {{ todo.recurrence_rule }}
          </span>
        </template>
        <template v-if="crossFolder && folderName">
          ·
          <span class="inline-block max-w-24 truncate align-bottom lowercase" :title="`folder: ${folderName}`">{{ folderName }}</span>
        </template>
        <template v-if="crossFolder && todo.is_archived"> · archived</template>
      </span>
      <div
        v-if="!todo.deleted && draggable !== false"
        class="drag-handle cursor-grab px-1 text-ink-faint active:cursor-grabbing lg:hidden"
        @click.stop
      >
        <Icon name="uil:draggabledots" class="text-sm" />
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
          <label class="cursor-pointer rounded px-2 py-0.5 text-ink-subtle transition-colors hover:text-ink-muted">
            <Icon name="uil:image" class="text-xs" />
            <input type="file" accept="image/*" class="hidden" @change="(e: Event) => emit('image-select', e)" >
          </label>
          <button
            type="button"
            class="cursor-pointer rounded px-2 py-0.5 text-ink-subtle transition-colors hover:text-ink-muted"
            @click="emit('expand')"
          >
            <Icon name="uil:expand-arrows-alt" class="text-xs" />
          </button>
          <button type="button" class="cursor-pointer rounded px-2 py-0.5 text-xs text-ink-subtle hover:text-white" @click="emit('cancel')">
            cancel
          </button>
          <button type="button" class="cursor-pointer rounded px-2 py-0.5 text-xs text-ink-subtle hover:text-white" @click="emit('save')">
            save
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.todo-body :deep(ul) {
  list-style-type: disc;
  padding-left: 1.2rem;
}
.todo-body :deep(ol) {
  list-style-type: decimal;
  padding-left: 1.2rem;
}
.todo-body :deep(li) {
  margin: 0.15rem 0;
  overflow-wrap: break-word;
  word-break: break-word;
  min-width: 0;
}
.todo-body :deep(p) {
  margin: 0;
}
.todo-body :deep(ul[data-type='taskList']) {
  list-style: none;
  padding-left: 0;
}
.todo-body :deep(ul[data-type='taskList'] li) {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  overflow-wrap: break-word;
  word-break: break-word;
  min-width: 0;
}
.todo-body :deep(ul[data-type='taskList'] li > div) {
  min-width: 0;
  flex: 1;
}
.todo-body :deep(ul[data-type='taskList'] li label) {
  pointer-events: none;
  flex-shrink: 0;
}
.todo-body :deep(ul[data-type='taskList'] li label input[type='checkbox']) {
  appearance: none;
  width: 0.9rem;
  height: 0.9rem;
  border: 1.5px solid rgba(255, 255, 255, 0.4);
  border-radius: 3px;
  background: transparent;
}
.todo-body :deep(ul[data-type='taskList'] li label input[type='checkbox']:checked) {
  background: #60a5fa;
  border-color: #60a5fa;
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 16 16' fill='white' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M12.207 4.793a1 1 0 010 1.414l-5 5a1 1 0 01-1.414 0l-2-2a1 1 0 011.414-1.414L6.5 9.086l4.293-4.293a1 1 0 011.414 0z'/%3E%3C/svg%3E");
  background-size: 100%;
}
</style>
