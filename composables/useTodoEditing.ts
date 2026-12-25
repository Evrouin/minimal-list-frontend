import { computed, ref } from 'vue'
import type { Todo } from '@/types'
import type { LinkPreview, NoteColor, RecurrenceRule } from '~/types/todo'
import { useTodoStore } from '~/stores/todos'

/**
 * Draft state and save logic for NoteEditor (create and edit share one code path).
 *
 *   const draft = useTodoEditing({ folderUuid: () => folderStore.activeFolder?.uuid ?? null })
 *   draft.start(note)       // edit an existing note (copies its fields; the store is untouched until save)
 *   draft.start(null)       // new note with the default color
 *   await draft.save()      // true on success; sets draft.error otherwise
 *
 * Rules
 *   - A note needs at least one of: title, body text (incl. a checklist), image or recording.
 *   - User text is saved exactly as typed (no lowercasing).
 *   - `isDirty` compares the draft with the state it started from (used for the discard prompt).
 */
interface UseTodoEditingOptions {
  /** Folder for new notes. */
  folderUuid?: () => string | null
}

export const stripHtml = (html: string) =>
  html
    .replaceAll(/<[^>]*>/g, '')
    .replaceAll('\u00a0', '')
    .replaceAll('&nbsp;', '')
    .trim()

const defaultColor = (): NoteColor => {
  try {
    return (localStorage.getItem('defaultNoteColor') as NoteColor) || 'default'
  } catch {
    return 'default'
  }
}

export function useTodoEditing(options: UseTodoEditingOptions = {}) {
  const todoStore = useTodoStore()
  const { previewsNow, fetchMissing } = useLinkPreviews()

  /**
   * FE-12: the save never waits for link previews. Missing ones are fetched afterwards and stored
   * with a PATCH of `link_previews` only (none when every preview was cached).
   */
  const fetchPreviewsLater = (uuid: string | undefined, html: string, have: LinkPreview[]) => {
    if (!uuid) return
    void fetchMissing(html, have)
      .then((list) => (list ? todoStore.setLinkPreviews(uuid, list) : undefined))
      .catch(() => {})
  }

  /** The note being edited; null while creating. */
  const note = ref<Todo | null>(null)
  const title = ref('')
  const body = ref('')
  const color = ref<NoteColor>('default')
  const pinned = ref(false)
  const reminderAt = ref<string | null>(null)
  const recurrence = ref<RecurrenceRule>('none')
  const imageFile = ref<File | null>(null)
  const imagePreview = ref('')
  const audioFile = ref<File | null>(null)
  const audioPreview = ref('')
  /** The note's existing recording was removed in this draft. */
  const audioRemoved = ref(false)
  const saving = ref(false)
  const error = ref('')

  const initial = ref('')
  const snapshot = () =>
    JSON.stringify([title.value, body.value, color.value, pinned.value, reminderAt.value, recurrence.value, !!imageFile.value, !!audioFile.value, audioRemoved.value])

  const isCreate = computed(() => !note.value)
  const hasBody = computed(() => stripHtml(body.value).length > 0 || body.value.includes('data-type="taskItem"'))
  /** Image currently shown in the editor: a new pick, else the note's own. */
  const image = computed(() => imagePreview.value || note.value?.thumbnail || note.value?.image || '')
  /** Recording currently attached: a new one, else the note's own unless removed. */
  const audio = computed(() => audioPreview.value || (audioRemoved.value ? '' : (note.value?.audio ?? '')))
  const hasContent = computed(() => hasBody.value || !!image.value || !!audio.value)
  const canSave = computed(() => !!title.value.trim() || hasContent.value)
  const isDirty = computed(() => snapshot() !== initial.value)

  const revoke = (url: string) => {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url)
  }

  const clearFiles = () => {
    revoke(imagePreview.value)
    revoke(audioPreview.value)
    imageFile.value = null
    imagePreview.value = ''
    audioFile.value = null
    audioPreview.value = ''
    audioRemoved.value = false
  }

  const start = (target: Todo | null) => {
    clearFiles()
    note.value = target
    title.value = target?.title ?? ''
    body.value = target?.body ?? ''
    color.value = target?.color ?? defaultColor()
    pinned.value = target?.pinned ?? false
    reminderAt.value = target?.reminder_at ?? null
    recurrence.value = target?.recurrence_rule ?? 'none'
    error.value = ''
    saving.value = false
    initial.value = snapshot()
  }

  const reset = () => {
    clearFiles()
    note.value = null
    title.value = ''
    body.value = ''
    error.value = ''
    initial.value = snapshot()
  }

  const setImage = async (file: File) => {
    const compressed = await compressImage(file)
    revoke(imagePreview.value)
    imageFile.value = compressed
    imagePreview.value = URL.createObjectURL(compressed)
  }

  /** Only a newly picked image can be removed (the API has no image delete). */
  const clearImage = () => {
    revoke(imagePreview.value)
    imageFile.value = null
    imagePreview.value = ''
  }

  const setAudio = (file: File, url: string) => {
    revoke(audioPreview.value)
    audioFile.value = file
    audioPreview.value = url
  }

  const removeAudio = () => {
    if (audioPreview.value) {
      revoke(audioPreview.value)
      audioFile.value = null
      audioPreview.value = ''
    }
    if (note.value?.audio) audioRemoved.value = true
  }

  const buildCreatePayload = (previews: LinkPreview[]): Partial<Todo> | FormData => {
    const folder = options.folderUuid?.() ?? null
    if (imageFile.value || audioFile.value) {
      const fd = new FormData()
      fd.append('title', title.value.trim())
      fd.append('body', body.value)
      fd.append('color', color.value)
      if (pinned.value) fd.append('pinned', 'true')
      if (reminderAt.value) fd.append('reminder_at', reminderAt.value)
      if (reminderAt.value && recurrence.value !== 'none') fd.append('recurrence_rule', recurrence.value)
      if (imageFile.value) fd.append('image', imageFile.value)
      if (audioFile.value) fd.append('audio', audioFile.value)
      if (previews.length) fd.append('link_previews', JSON.stringify(previews))
      if (folder) fd.append('folder', folder)
      return fd
    }
    return {
      title: title.value.trim(),
      body: body.value,
      color: color.value,
      pinned: pinned.value,
      reminder_at: reminderAt.value,
      recurrence_rule: reminderAt.value ? recurrence.value : 'none',
      link_previews: previews,
      folder,
    }
  }

  /** Saves the draft. Resolves true on success (or when there is nothing to save on an edit). */
  const save = async (): Promise<boolean> => {
    if (saving.value) return false
    if (!canSave.value) {
      error.value = 'add a title or some text to save'
      return false
    }
    if (note.value && !isDirty.value) return true
    saving.value = true
    error.value = ''
    try {
      const target = note.value
      const html = body.value
      if (!target) {
        const previews = previewsNow(html, [])
        const created = await todoStore.addTodo(buildCreatePayload(previews))
        fetchPreviewsLater(created?.uuid, html, previews)
      } else {
        const current = todoStore.todos.find((t) => t.uuid === target.uuid) ?? target
        const previews = previewsNow(html, current.link_previews ?? [])
        const updated: Todo = {
          ...current,
          title: title.value.trim(),
          body: body.value,
          color: color.value,
          pinned: pinned.value,
          reminder_at: reminderAt.value,
          recurrence_rule: recurrence.value,
          link_previews: previews,
          editing: false,
        }
        if (audioRemoved.value && !audioFile.value) updated.audio = null
        await todoStore.updateTodo(updated, imageFile.value ?? undefined, audioFile.value ?? undefined)
        fetchPreviewsLater(target.uuid, html, previews)
      }
      initial.value = snapshot()
      return true
    } catch (e: unknown) {
      const msg = (e as Error)?.message || ''
      error.value = msg.includes('limit') ? 'note limit reached' : note.value ? 'failed to save note' : 'failed to add note'
      return false
    } finally {
      saving.value = false
    }
  }

  return {
    note,
    title,
    body,
    color,
    pinned,
    reminderAt,
    recurrence,
    imageFile,
    imagePreview,
    audioFile,
    audioPreview,
    audioRemoved,
    saving,
    error,
    isCreate,
    hasBody,
    image,
    audio,
    canSave,
    isDirty,
    start,
    reset,
    setImage,
    clearImage,
    setAudio,
    removeAudio,
    save,
  }
}
