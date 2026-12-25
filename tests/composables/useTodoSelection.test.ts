import { describe, it, expect, vi, afterEach } from 'vitest'
import { ref } from 'vue'
import { useTodoSelection } from '~/composables/useTodoSelection'
import type { Todo } from '~/types'

afterEach(() => {
  vi.useRealTimers()
})

const setup = () =>
  useTodoSelection({
    filteredTodos: ref([{ uuid: 'a', pinned: false, deleted: false } as Todo]),
    isDragging: ref(false),
    audioInteracting: ref(false),
    isTodoEditing: () => false,
    tap: vi.fn(),
  })

describe('useTodoSelection', () => {
  it('does not reveal the checkbox on a hover timer', () => {
    vi.useFakeTimers()
    const s = setup()
    s.startHover('a')
    vi.advanceTimersByTime(2000)
    expect(s.hasCheckbox('a')).toBe(false)
  })

  it('selects on long-press and exits cleanly', () => {
    vi.useFakeTimers()
    const s = setup()
    s.startLongPress('a')
    vi.advanceTimersByTime(600)
    expect(s.isSelected('a')).toBe(true)
    expect(s.multiSelectMode.value).toBe(true)
    s.exitMultiSelect()
    expect(s.selectedIds.value).toEqual([])
    expect(s.hasCheckbox('a')).toBe(false)
  })
})
