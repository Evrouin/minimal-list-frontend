/**
 * Local (per-device) preferences, persisted in localStorage under the keys other code already reads.
 *
 *   showNoteCount      'show_note_count'   sidebar counts
 *   hapticsEnabled     'hapticsEnabled'    read by useHaptics
 *   defaultNoteColor   'defaultNoteColor'  read by the note composer
 */
import { readonly, ref } from 'vue'
import type { NoteColor } from '~/types/todo'

const NOTE_COLORS: NoteColor[] = ['default', 'red', 'yellow', 'green', 'purple']
const hasStorage = () => typeof localStorage !== 'undefined'

const showNoteCount = ref(false)
const hapticsEnabled = ref(true)
const defaultNoteColor = ref<NoteColor>('default')

const load = () => {
  if (!hasStorage()) return
  showNoteCount.value = localStorage.getItem('show_note_count') === 'true'
  hapticsEnabled.value = localStorage.getItem('hapticsEnabled') !== 'false'
  const color = localStorage.getItem('defaultNoteColor') as NoteColor | null
  defaultNoteColor.value = color && NOTE_COLORS.includes(color) ? color : 'default'
}
load()

export const useSettings = () => {
  const setShowNoteCount = (value: boolean) => {
    showNoteCount.value = value
    localStorage.setItem('show_note_count', String(value))
  }
  const toggleNoteCount = () => setShowNoteCount(!showNoteCount.value)

  const setHapticsEnabled = (value: boolean) => {
    hapticsEnabled.value = value
    localStorage.setItem('hapticsEnabled', String(value))
  }

  const setDefaultNoteColor = (value: NoteColor) => {
    defaultNoteColor.value = value
    localStorage.setItem('defaultNoteColor', value)
  }

  return {
    showNoteCount: readonly(showNoteCount),
    hapticsEnabled: readonly(hapticsEnabled),
    defaultNoteColor: readonly(defaultNoteColor),
    noteColorNames: NOTE_COLORS,
    toggleNoteCount,
    setShowNoteCount,
    setHapticsEnabled,
    setDefaultNoteColor,
    reload: load,
  }
}
