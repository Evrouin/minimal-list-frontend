<!--
  TiptapEditor: rich-text body editor (bold, italic, strike, bullet/ordered/task lists) with a formatting toolbar.

  Props
    modelValue: string          HTML (v-model)
    placeholder?: string        default 'type something…'
    submitOnEnter?: boolean     default true: plain Enter (outside lists) emits `submit` instead of a new line.
                                ⌘/ctrl+Enter always emits `submit`.
    label?: string              aria-label of the editable area, default 'note body'
  Emits
    update:modelValue, submit
  Exposes
    focus()
  The user's text is shown as typed (no lowercasing).
-->
<script setup lang="ts">
import { ref, shallowRef, onMounted, onBeforeUnmount, watch } from 'vue'
import { Editor, EditorContent } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'

const props = withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
    submitOnEnter?: boolean
    label?: string
  }>(),
  { placeholder: undefined, submitOnEnter: true, label: 'note body' },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'submit': []
}>()

const editor = shallowRef<Editor | null>(null)
const ready = ref(false)
// Bumped on every transaction so the toolbar's active states re-render.
const tick = ref(0)

onMounted(() => {
  const instance = new Editor({
    content: props.modelValue,
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        horizontalRule: false,
        blockquote: false,
        code: false,
        dropcursor: false,
        gapcursor: false,
      }),
      Placeholder.configure({
        placeholder: props.placeholder || 'type something…',
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
    ],
    editorProps: {
      attributes: {
        'class': 'note-prose outline-none text-body text-ink min-h-[1.5rem]',
        'role': 'textbox',
        'aria-multiline': 'true',
        'aria-label': props.label,
      },
      handleKeyDown: (_view: unknown, event: KeyboardEvent) => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault()
          emit('submit')
          return true
        }
        if (
          props.submitOnEnter &&
          event.key === 'Enter' &&
          !event.shiftKey &&
          editor.value &&
          !editor.value.isActive('bulletList') &&
          !editor.value.isActive('orderedList') &&
          !editor.value.isActive('taskList')
        ) {
          event.preventDefault()
          emit('submit')
          return true
        }
        return false
      },
    },
    onUpdate: ({ editor: e }) => {
      emit('update:modelValue', e.getHTML())
    },
    onTransaction: () => {
      tick.value++
    },
  })
  editor.value = instance
  ready.value = true
})

watch(
  () => props.modelValue,
  (val) => {
    if (editor.value && editor.value.getHTML() !== val) {
      editor.value.commands.setContent(val, { emitUpdate: false })
    }
  },
)

onBeforeUnmount(() => editor.value?.destroy())

type FormatType = 'bold' | 'italic' | 'strike' | 'bulletList' | 'orderedList' | 'taskList'

const toggle = (type: FormatType) => {
  if (!editor.value) return
  const chain = editor.value.chain().focus()
  switch (type) {
    case 'bold':
      chain.toggleBold().run()
      break
    case 'italic':
      chain.toggleItalic().run()
      break
    case 'strike':
      chain.toggleStrike().run()
      break
    case 'bulletList':
      chain.toggleBulletList().run()
      break
    case 'orderedList':
      chain.toggleOrderedList().run()
      break
    case 'taskList':
      chain.toggleTaskList().run()
      break
  }
}

const isActive = (type: FormatType) => {
  void tick.value
  return editor.value?.isActive(type) ?? false
}

const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
const mod = isMac ? '⌘' : 'ctrl+'
const shift = isMac ? '⇧' : 'shift+'

// Shortcuts are StarterKit / TaskList defaults.
const buttons: { type: FormatType; label: string; icon: string; keys: string }[] = [
  { type: 'bold', label: 'bold', icon: 'uil:bold', keys: `${mod}b` },
  { type: 'italic', label: 'italic', icon: 'uil:italic', keys: `${mod}i` },
  { type: 'strike', label: 'strikethrough', icon: 'uil:text-strike-through', keys: `${mod}${shift}s` },
  { type: 'bulletList', label: 'bullet list', icon: 'uil:list-ul', keys: `${mod}${shift}8` },
  { type: 'orderedList', label: 'numbered list', icon: 'uil:list-ol', keys: `${mod}${shift}7` },
  { type: 'taskList', label: 'checklist', icon: 'uil:check-square', keys: `${mod}${shift}9` },
]

defineExpose({ focus: () => editor.value?.commands.focus() })
</script>

<template>
  <div v-if="ready && editor" class="tiptap-wrapper flex min-h-0 flex-1 flex-col">
    <div class="-ml-1.5 mb-2 flex shrink-0 gap-0.5" role="toolbar" aria-label="formatting">
      <button
        v-for="btn in buttons"
        :key="btn.type"
        type="button"
        :aria-label="btn.label"
        :aria-pressed="isActive(btn.type)"
        :title="`${btn.label} ${btn.keys}`"
        class="grid size-10 cursor-pointer place-items-center rounded-md transition-colors duration-fast focus-ring sm:size-8"
        :class="isActive(btn.type) ? 'bg-ink/15 text-ink' : 'text-ink-subtle hover:bg-ink/10 hover:text-ink'"
        @mousedown.prevent
        @click="toggle(btn.type)"
      >
        <Icon :name="btn.icon" class="size-4" aria-hidden="true" />
      </button>
    </div>
    <EditorContent :editor="editor" class="min-h-0 flex-1 overflow-y-auto" />
  </div>
</template>

<style>
.tiptap-wrapper .tiptap p.is-editor-empty:first-child::before {
  content: attr(data-placeholder);
  float: left;
  color: var(--color-ink-faint);
  pointer-events: none;
  height: 0;
}
</style>
