import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { Todo } from '~/types'
import { useTodoStore } from '~/stores/todos'
import { useBulkActions } from '~/composables/useBulkActions'

const note = (uuid: string, extra: Partial<Todo> = {}): Todo => ({
  uuid,
  folder: null,
  title: uuid,
  body: '',
  color: 'default',
  completed: false,
  deleted: false,
  pinned: false,
  editing: false,
  is_archived: false,
  archived_by_folder: false,
  ...extra,
})

describe('useBulkActions', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('archives the selection and undo unarchives it', async () => {
    const store = useTodoStore()
    const archive = vi.spyOn(store, 'archiveNote').mockImplementation(async (id) => note(id))
    const unarchive = vi.spyOn(store, 'unarchiveNote').mockResolvedValue()
    const showToast = vi.fn()
    const exitMultiSelect = vi.fn()
    const { bulkArchiveSelected } = useBulkActions({ exitMultiSelect, tap: vi.fn(), showToast })
    await bulkArchiveSelected(['a', 'b'])
    expect(exitMultiSelect).toHaveBeenCalled()
    expect(archive).toHaveBeenCalledTimes(2)
    expect(showToast.mock.calls[0]![0]).toBe('2 notes archived')
    showToast.mock.calls[0]![2]()
    expect(unarchive).toHaveBeenCalledWith('a', expect.objectContaining({ uuid: 'a' }))
    expect(unarchive).toHaveBeenCalledWith('b', expect.objectContaining({ uuid: 'b' }))
  })

  it('reports archive failures', async () => {
    const store = useTodoStore()
    vi.spyOn(store, 'archiveNote').mockImplementation(async (id) => {
      if (id === 'b') throw new Error('archive failed')
      return note(id)
    })
    const showToast = vi.fn()
    const notify = vi.fn()
    const { bulkArchiveSelected } = useBulkActions({ exitMultiSelect: vi.fn(), tap: vi.fn(), showToast, notify })
    await bulkArchiveSelected(['a', 'b'])
    expect(showToast.mock.calls[0]![0]).toBe('1 note archived')
    expect(notify).toHaveBeenCalledWith('failed to archive 1 note', 3000, 'error')
  })

  it('names trash vs permanent deletes in the toast', () => {
    const store = useTodoStore()
    store.todos = [note('a'), note('d', { deleted: true })]
    const showToast = vi.fn()
    const actions = useBulkActions({ exitMultiSelect: vi.fn(), tap: vi.fn(), showToast })
    actions.requestBulkDelete(['a'])
    actions.confirmBulkDelete()
    expect(showToast.mock.calls[0]![0]).toBe('1 note moved to trash')
    actions.requestBulkDelete(['d'])
    actions.confirmBulkDelete()
    expect(showToast.mock.calls[1]![0]).toBe('1 note deleted forever')
  })
})
