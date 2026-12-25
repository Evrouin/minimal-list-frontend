<!--
  NoteEditor: the one editor for creating and editing notes.

  Presentations
    - modal (sm and up): centered dialog, max-w-xl; "expand" grows it to max-w-4xl / 85vh.
    - full screen (below sm): always; cancel / save move to a top bar.

  Toolbar (same order everywhere)
    left   color · reminder · image · voice
    right  pin · move · archive · ⋯ (mark done, move to trash)      (create: pin only)
    end    cancel / save                                           (mobile: top bar)

  Props
    open: boolean
    note: Todo | null          note to edit; null creates a new one
    folderUuid?: string | null folder for new notes
  Emits
    close                      the editor wants to close (saved, cancelled or discarded); the parent sets open=false
    saved                      after a successful save
    move [note]                edits were saved; the parent opens the folder picker (editor stays open)
    archive [note]             edits were saved; the parent archives and closes
    toggle-completion [note]   edits were saved; the parent toggles completion and closes
    delete [note]              the parent confirms and closes (unsaved edits are dropped)
  Exposes
    save(): Promise<boolean>

  Esc, a backdrop click and Android back ask "discard changes?" when the draft is dirty.
  The cancel button discards right away (it is an explicit choice).
-->
<script setup lang="ts">
import type { Todo } from '@/types'
import { useBackHandler } from '~/composables/useBackHandler'

const props = defineProps<{
  open: boolean
  note: Todo | null
  folderUuid?: string | null
}>()

const emit = defineEmits<{
  'close': []
  'saved': []
  'move': [note: Todo]
  'archive': [note: Todo]
  'toggle-completion': [note: Todo]
  'delete': [note: Todo]
}>()

const { tap } = useHaptics()
const noteColors = useNoteColors()
const draft = useTodoEditing({ folderUuid: () => props.folderUuid ?? null })
const { title, body, color, pinned, reminderAt, recurrence, saving, error, isCreate, image, audio, canSave, needsTitle, isDirty } = draft

const uid = useId()
const titleId = `${uid}-title`
const errorId = `${uid}-error`

// --- presentation ---
const isSmall = ref(false)
let smQuery: MediaQueryList | null = null
const onQuery = (e: MediaQueryListEvent) => {
  isSmall.value = e.matches
}
onMounted(() => {
  smQuery = globalThis.matchMedia('(max-width: 639.98px)')
  isSmall.value = smQuery.matches
  smQuery.addEventListener('change', onQuery)
})
onBeforeUnmount(() => smQuery?.removeEventListener('change', onQuery))

const expanded = ref(false)
const fullscreen = computed(() => isSmall.value)
const large = computed(() => fullscreen.value || expanded.value)

const recording = ref(false)
const menuOpen = ref(false)
const discardOpen = ref(false)

// --- open / close ---
const titleRef = ref<HTMLInputElement | null>(null)
const editorRef = ref<{ focus: () => void } | null>(null)
let focusBody = false
let backPushed = false

// The body editor is lazy; focus it once it exists.
watch(editorRef, (el) => {
  if (el && focusBody && props.open) {
    focusBody = false
    el.focus()
  }
})

const requestClose = () => {
  if (saving.value) return
  if (menuOpen.value) {
    menuOpen.value = false
    return
  }
  if (isDirty.value) discardOpen.value = true
  else emit('close')
}

const onBack = () => {
  if (discardOpen.value) discardOpen.value = false
  else requestClose()
}

const discard = () => {
  discardOpen.value = false
  emit('close')
}

const cancel = () => {
  if (saving.value) return
  emit('close')
}

const save = () => draft.save()

const saveAndClose = async () => {
  if (recording.value) return
  if (await draft.save()) {
    emit('saved')
    emit('close')
  }
}

// Backdrop: only a click that started on the backdrop closes (not a text selection that ended there).
let downOnBackdrop = false
const onBackdropDown = (e: MouseEvent) => {
  downOnBackdrop = e.target === e.currentTarget
}
const onBackdropClick = (e: MouseEvent) => {
  if (!fullscreen.value && downOnBackdrop && e.target === e.currentTarget) requestClose()
  downOnBackdrop = false
}

// --- actions ---
const fileInput = ref<HTMLInputElement | null>(null)
const onImagePicked = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) await draft.setImage(file)
  input.value = ''
}

const togglePin = () => {
  tap()
  pinned.value = !pinned.value
}

const afterSave = async (event: 'move' | 'archive' | 'toggle-completion') => {
  menuOpen.value = false
  const target = props.note
  if (!target || recording.value) return
  if (!(await draft.save())) return
  const fresh = useTodoStore().todos.find((t) => t.uuid === target.uuid) ?? target
  if (event === 'move') emit('move', fresh)
  else if (event === 'archive') emit('archive', fresh)
  else emit('toggle-completion', fresh)
}

const requestDelete = () => {
  menuOpen.value = false
  if (props.note) emit('delete', props.note)
}

// --- overflow menu ---
const menuRef = ref<HTMLElement | null>(null)
const menuButtonRef = ref<HTMLElement | null>(null)
const menuItems = () => Array.from(menuRef.value?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
const openMenu = async () => {
  menuOpen.value = !menuOpen.value
  if (menuOpen.value) {
    await nextTick()
    menuItems()[0]?.focus()
  }
}
const onMenuKeydown = (e: KeyboardEvent) => {
  const items = menuItems()
  const i = items.indexOf(document.activeElement as HTMLElement)
  if (e.key === 'Escape') {
    e.stopPropagation()
    menuOpen.value = false
    menuButtonRef.value?.focus()
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    items[(i + 1) % items.length]?.focus()
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    items[(i - 1 + items.length) % items.length]?.focus()
  } else if (e.key === 'Tab') {
    menuOpen.value = false
  }
}
const onDocPointer = (e: PointerEvent) => {
  if (!menuOpen.value) return
  const t = e.target as Node
  if (!menuRef.value?.contains(t) && !menuButtonRef.value?.contains(t)) menuOpen.value = false
}
onMounted(() => document.addEventListener('pointerdown', onDocPointer, true))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointer, true))

const completed = computed(() => !!props.note?.completed)
const panelBg = computed(() => noteColors.value[color.value]?.bg || 'bg-gray-700')

const tool =
  'grid size-10 shrink-0 cursor-pointer place-items-center rounded-md text-ink-subtle transition-colors duration-fast hover:bg-ink/10 hover:text-ink focus-ring sm:size-8'

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      draft.start(props.note)
      expanded.value = false
      menuOpen.value = false
      discardOpen.value = false
      focusBody = !!props.note
      if (!backPushed) useBackHandler().push(onBack)
      backPushed = true
      nextTick(() => {
        if (!props.note) titleRef.value?.focus()
        else if (editorRef.value) {
          editorRef.value.focus()
          focusBody = false
        }
      })
    } else {
      if (backPushed) useBackHandler().pop()
      backPushed = false
      recording.value = false
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  if (backPushed) useBackHandler().pop()
  backPushed = false
})

defineExpose({ save })
</script>

<template>
  <ModalOverlay
    :show="open"
    :labelledby="titleId"
    :close-on-esc="!discardOpen"
    @close="requestClose"
    @mousedown="onBackdropDown"
    @click="onBackdropClick"
  >
    <div
      class="flex flex-col text-ink shadow-xl transition-[max-width,height] duration-base ease-standard"
      :class="[
        panelBg,
        fullscreen
          ? 'h-dvh w-full gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]'
          : ['mx-4 w-full gap-3 rounded-lg p-6', expanded ? 'h-[85vh] max-w-4xl' : 'max-h-[85vh] max-w-xl'],
      ]"
      data-note-editor
    >
      <h2 :id="titleId" class="sr-only">{{ isCreate ? 'new note' : 'edit note' }}</h2>

      <!-- Mobile top bar -->
      <div v-if="fullscreen" class="-mx-2 flex shrink-0 items-center justify-between">
        <AppButton variant="ghost" size="sm" :disabled="saving" @click="cancel">cancel</AppButton>
        <AppButton
          variant="primary"
          size="sm"
          :disabled="!canSave || recording"
          :loading="saving"
          loading-text="saving…"
          :aria-describedby="error || needsTitle ? errorId : undefined"
          @click="saveAndClose"
        >
          save
        </AppButton>
      </div>

      <ImagePreview
        v-if="image"
        :src="image"
        :padding="fullscreen ? 4 : 6"
        :removable="!!draft.imagePreview.value"
        class="shrink-0"
        :class="fullscreen ? '!mt-0 overflow-hidden rounded-lg' : ''"
        @remove="draft.clearImage()"
      />

      <div class="flex shrink-0 items-start gap-2">
        <input
          ref="titleRef"
          v-model="title"
          type="text"
          placeholder="title"
          aria-label="title"
          maxlength="100"
          autocomplete="off"
          class="min-w-0 flex-1 border-b border-line bg-transparent pb-2 text-title font-bold text-ink placeholder:text-ink-faint focus-underline"
          @keydown.enter.prevent="editorRef?.focus()"
        >
        <button
          v-if="!fullscreen"
          type="button"
          :class="tool"
          class="-mt-1.5 -mr-2"
          :aria-label="expanded ? 'collapse editor' : 'expand editor'"
          :title="expanded ? 'collapse' : 'expand'"
          :aria-pressed="expanded"
          @click="expanded = !expanded"
        >
          <Icon :name="expanded ? 'uil:compress-arrows' : 'uil:expand-arrows-alt'" class="size-4" aria-hidden="true" />
        </button>
      </div>

      <div
        class="flex min-h-0 cursor-text flex-col"
        :class="large ? 'flex-1' : 'max-h-[50vh] min-h-37.5'"
        @click.self="editorRef?.focus()"
      >
        <LazyTiptapEditor ref="editorRef" v-model="body" placeholder="take a note…" :submit-on-enter="!large" @submit="saveAndClose" />
      </div>

      <AudioPlayer v-if="audio" :src="audio" removable class="shrink-0" @remove="draft.removeAudio()" />

      <p v-if="error" :id="errorId" role="alert" class="shrink-0 text-meta text-danger-ink lowercase">{{ error }}</p>
      <p v-else-if="needsTitle" :id="errorId" class="shrink-0 text-meta text-ink-subtle lowercase">add a title to save</p>

      <!-- Toolbar -->
      <div class="-mx-2 flex shrink-0 flex-wrap items-center gap-y-1" role="toolbar" aria-label="note actions">
        <div class="flex items-center">
          <div class="grid h-10 min-w-10 place-items-center sm:h-8 sm:min-w-8">
            <ColorPicker v-model="color" />
          </div>
          <ReminderPicker v-if="!recording" v-model="reminderAt" v-model:recurrence="recurrence" sm />
          <button v-if="!recording" type="button" :class="tool" aria-label="add image" title="add image" @click="fileInput?.click()">
            <Icon name="uil:image" class="size-4" aria-hidden="true" />
          </button>
          <input ref="fileInput" type="file" accept="image/*" class="hidden" tabindex="-1" aria-hidden="true" @change="onImagePicked" >
          <AudioRecorder @recorded="(f, u) => draft.setAudio(f, u)" @update:recording="(v) => (recording = v)" />
        </div>

        <div class="ml-auto flex items-center">
          <button
            type="button"
            :class="[tool, pinned && 'text-accent-ink']"
            :aria-label="pinned ? 'unpin' : 'pin'"
            :title="pinned ? 'unpin' : 'pin'"
            :aria-pressed="pinned"
            @click="togglePin"
          >
            <Icon :name="pinned ? 'uil:bookmark-full' : 'uil:bookmark'" class="size-4" aria-hidden="true" />
          </button>
          <template v-if="!isCreate">
            <button type="button" :class="tool" aria-label="move to folder" title="move to folder" :disabled="saving" @click="afterSave('move')">
              <Icon name="uil:folder" class="size-4" aria-hidden="true" />
            </button>
            <button type="button" :class="tool" aria-label="archive" title="archive" :disabled="saving" @click="afterSave('archive')">
              <Icon name="uil:archive" class="size-4" aria-hidden="true" />
            </button>
            <div class="relative">
              <button
                ref="menuButtonRef"
                type="button"
                :class="[tool, menuOpen && 'bg-ink/10 text-ink']"
                aria-label="more actions"
                title="more"
                aria-haspopup="menu"
                :aria-expanded="menuOpen"
                @click="openMenu"
              >
                <Icon name="uil:ellipsis-h" class="size-4" aria-hidden="true" />
              </button>
              <Transition name="slide-up">
                <div
                  v-if="menuOpen"
                  ref="menuRef"
                  role="menu"
                  aria-label="more actions"
                  class="absolute right-0 bottom-full z-10 mb-1 w-44 rounded-md bg-surface-raised py-1 shadow-lg ring-1 ring-line"
                  @keydown="onMenuKeydown"
                >
                  <button
                    type="button"
                    role="menuitem"
                    class="flex h-10 w-full cursor-pointer items-center gap-2 px-3 text-left text-body text-ink-muted lowercase hover:bg-ink/10 hover:text-ink focus-ring-inset sm:h-9"
                    @click="afterSave('toggle-completion')"
                  >
                    <Icon :name="completed ? 'uil:circle' : 'uil:check-circle'" class="size-4" aria-hidden="true" />
                    {{ completed ? 'mark not done' : 'mark done' }}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    class="flex h-10 w-full cursor-pointer items-center gap-2 px-3 text-left text-body text-danger-ink lowercase hover:bg-danger/15 focus-ring-inset sm:h-9"
                    @click="requestDelete"
                  >
                    <Icon name="uil:trash-alt" class="size-4" aria-hidden="true" />
                    move to trash
                  </button>
                </div>
              </Transition>
            </div>
          </template>
        </div>

        <div v-if="!fullscreen" class="ml-2 flex items-center gap-2 pl-1">
          <AppButton variant="ghost" size="sm" :disabled="saving" @click="cancel">cancel</AppButton>
          <AppButton
            variant="primary"
            size="sm"
            :disabled="!canSave || recording"
            :loading="saving"
            loading-text="saving…"
            :title="canSave ? 'save' : 'add a title to save'"
            :aria-describedby="error || needsTitle ? errorId : undefined"
            @click="saveAndClose"
          >
            save
          </AppButton>
        </div>
      </div>
    </div>
  </ModalOverlay>

  <ConfirmDialog
    v-model="discardOpen"
    title="discard changes?"
    message="your edits to this note will be lost."
    confirm-text="discard"
    cancel-text="keep editing"
    @confirm="discard"
  />
</template>
