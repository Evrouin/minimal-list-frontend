import type { NoteColor } from '~/types/todo'

/**
 * Note background classes per theme. `hover` is a state treatment shared by every color
 * (ring + shadow on hover-capable devices); it never changes the fill.
 */
type ColorSet = { bg: string; hover: string }

const hover = 'hover:shadow-lg hover:ring-1 hover:ring-ink/15'

const dark: Record<NoteColor, ColorSet> = {
  default: { bg: 'bg-surface', hover },
  red: { bg: 'bg-[#3b1219]', hover },
  yellow: { bg: 'bg-[#3d3419]', hover },
  green: { bg: 'bg-[#1c3a2a]', hover },
  purple: { bg: 'bg-[#3d1f3d]', hover },
}

const light: Record<NoteColor, ColorSet> = {
  default: { bg: 'bg-surface', hover },
  red: { bg: 'bg-[#FCE8E6]', hover },
  yellow: { bg: 'bg-[#FEF7E0]', hover },
  green: { bg: 'bg-[#E6F4EA]', hover },
  purple: { bg: 'bg-[#F3E8FD]', hover },
}

export const noteColorSets = { dark, light } as const

export const noteColors = dark
