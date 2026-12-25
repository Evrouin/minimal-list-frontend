import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import '../vue-globals'
import { useUndoToast, UNDO_WINDOW_MS } from '~/composables/useToast'

describe('useUndoToast', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    useUndoToast().toasts.value = []
    vi.useRealTimers()
  })

  it('commits an undoable toast after the 5s window', () => {
    const { show, toasts } = useUndoToast()
    const commit = vi.fn()
    show('note deleted', commit, vi.fn())
    vi.advanceTimersByTime(UNDO_WINDOW_MS - 1)
    expect(commit).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(commit).toHaveBeenCalledOnce()
    expect(toasts.value).toHaveLength(0)
    expect(UNDO_WINDOW_MS).toBe(5000)
  })

  it('pauses while hovered and resumes with the remaining time', () => {
    const { show, pause, resume } = useUndoToast()
    const commit = vi.fn()
    const id = show('note deleted', commit, vi.fn())
    vi.advanceTimersByTime(2000)
    pause(id)
    vi.advanceTimersByTime(60_000)
    expect(commit).not.toHaveBeenCalled()
    resume(id)
    vi.advanceTimersByTime(2999)
    expect(commit).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(commit).toHaveBeenCalledOnce()
  })

  it('undo rolls back without committing', () => {
    const { show, undo, toasts } = useUndoToast()
    const commit = vi.fn()
    const rollback = vi.fn()
    const id = show('note deleted', commit, rollback)
    undo(id)
    vi.advanceTimersByTime(UNDO_WINDOW_MS)
    expect(rollback).toHaveBeenCalledOnce()
    expect(commit).not.toHaveBeenCalled()
    expect(toasts.value).toHaveLength(0)
  })

  it('notify keeps its kind and expires', () => {
    const { notify, toasts } = useUndoToast()
    notify('failed to move note', 3000, 'error')
    expect(toasts.value[0]?.kind).toBe('error')
    expect(toasts.value[0]?.undoable).toBe(false)
    vi.advanceTimersByTime(3000)
    expect(toasts.value).toHaveLength(0)
  })
})
