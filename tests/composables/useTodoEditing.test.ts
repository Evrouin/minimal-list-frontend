import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { Todo } from '~/types'
import { useTodoStore } from '~/stores/todos'
import { useTodoEditing, stripHtml } from '~/composables/useTodoEditing'

vi.stubGlobal('compressImage', async (f: File) => f)

const makeTodo = (overrides: Partial<Todo> & { uuid: string }): Todo => ({
  folder: null,
  title: '',
  body: '',
  color: 'default',
  completed: false,
  deleted: false,
  pinned: false,
  editing: false,
  is_archived: false,
  archived_by_folder: false,
  ...overrides,
})

describe('useTodoEditing', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('strips html to detect an empty body', () => {
    expect(stripHtml('<p></p>')).toBe('')
    expect(stripHtml('<p>&nbsp;</p>')).toBe('')
    expect(stripHtml('<p>Hi</p>')).toBe('Hi')
  })

  it('saves with a title, body text or a checklist; not when empty', () => {
    const d = useTodoEditing()
    d.start(null)
    expect(d.canSave.value).toBe(false)
    d.body.value = '<p>body</p>'
    expect(d.canSave.value).toBe(true)
    d.body.value = '<p> </p>'
    expect(d.canSave.value).toBe(false)
    d.body.value = '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p></p></li></ul>'
    expect(d.canSave.value).toBe(true)
    d.body.value = ''
    d.title.value = 'Call Mika'
    expect(d.canSave.value).toBe(true)
  })

  it('creates with the text exactly as typed and the given folder', async () => {
    const store = useTodoStore()
    const add = vi.spyOn(store, 'addTodo').mockResolvedValue(makeTodo({ uuid: 'n1' }))
    const d = useTodoEditing({ folderUuid: () => 'f1' })
    d.start(null)
    d.title.value = '  Trip to Kyoto '
    d.body.value = '<p>Book the Ryokan</p>'
    expect(await d.save()).toBe(true)
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ title: 'Trip to Kyoto', body: '<p>Book the Ryokan</p>', folder: 'f1', recurrence_rule: 'none' }))
  })

  it('uses the saved default color for new notes', () => {
    localStorage.setItem('defaultNoteColor', 'green')
    const d = useTodoEditing()
    d.start(null)
    expect(d.color.value).toBe('green')
  })

  it('tracks dirty state against the starting note', () => {
    const d = useTodoEditing()
    d.start(makeTodo({ uuid: 'a', title: 'A', body: '<p>x</p>' }))
    expect(d.isDirty.value).toBe(false)
    d.pinned.value = true
    expect(d.isDirty.value).toBe(true)
    d.pinned.value = false
    expect(d.isDirty.value).toBe(false)
  })

  it('does not touch the store until save, then sends the draft', async () => {
    const store = useTodoStore()
    const note = makeTodo({ uuid: 'a', title: 'A', body: '<p>x</p>', audio: 'https://cdn/a.webm' })
    store.todos = [note]
    const update = vi.spyOn(store, 'updateTodo').mockResolvedValue()
    const d = useTodoEditing()
    d.start(note)
    d.title.value = 'A edited'
    d.removeAudio()
    expect(store.todos[0]!.title).toBe('A')
    expect(await d.save()).toBe(true)
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ uuid: 'a', title: 'A edited', audio: null }), undefined, undefined)
    expect(d.isDirty.value).toBe(false)
  })

  it('skips the request when an edit has no changes', async () => {
    const store = useTodoStore()
    const note = makeTodo({ uuid: 'a', title: 'A' })
    store.todos = [note]
    const update = vi.spyOn(store, 'updateTodo')
    const d = useTodoEditing()
    d.start(note)
    expect(await d.save()).toBe(true)
    expect(update).not.toHaveBeenCalled()
  })

  it('reports a failed save and keeps the draft', async () => {
    const store = useTodoStore()
    const note = makeTodo({ uuid: 'a', title: 'A' })
    store.todos = [note]
    vi.spyOn(store, 'updateTodo').mockRejectedValue(new Error('update failed'))
    const d = useTodoEditing()
    d.start(note)
    d.title.value = 'B'
    expect(await d.save()).toBe(false)
    expect(d.error.value).toBe('failed to save note')
    expect(d.title.value).toBe('B')
    expect(d.isDirty.value).toBe(true)
  })

  it('saves without waiting for link previews, then patches only link_previews (FE-12)', async () => {
    const store = useTodoStore()
    const created = makeTodo({ uuid: 'n-new', body: '<p>https://a.test</p>' })
    const add = vi.spyOn(store, 'addTodo').mockResolvedValue(created)
    const setPreviews = vi.spyOn(store, 'setLinkPreviews').mockResolvedValue()
    const lp = [{ url: 'https://a.test', title: 'a', description: '', image: '', domain: 'a.test' }]
    let resolvePreview!: (v: unknown) => void
    const linkPreviews = useLinkPreviews() as unknown as { fetchMissing: ReturnType<typeof vi.fn> }
    vi.stubGlobal('useLinkPreviews', () => ({
      ...linkPreviews,
      previewsNow: () => [],
      fetchMissing: vi.fn(() => new Promise((r) => (resolvePreview = r))),
    }))
    const d = useTodoEditing()
    d.start(null)
    d.body.value = '<p>https://a.test</p>'
    expect(await d.save()).toBe(true)
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ link_previews: [] }))
    expect(setPreviews).not.toHaveBeenCalled()

    resolvePreview(lp)
    await new Promise((r) => setTimeout(r, 0))
    expect(setPreviews).toHaveBeenCalledWith('n-new', lp)
  })
})
