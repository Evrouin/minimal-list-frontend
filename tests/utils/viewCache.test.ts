import { describe, it, expect } from 'vitest'
import type { Todo } from '~/types'
import { createViewCache, matchesView, VIEW_FRESH_MS } from '~/utils/viewCache'

const note = (uuid: string, o: Partial<Todo> = {}): Todo => ({
  uuid,
  folder: 'A',
  title: uuid,
  body: '',
  color: 'default',
  completed: false,
  deleted: false,
  pinned: false,
  editing: false,
  is_archived: false,
  archived_by_folder: false,
  ...o,
})

describe('matchesView', () => {
  it('mirrors the list filters', () => {
    expect(matchesView('folder=A', note('n'))).toBe(true)
    expect(matchesView('folder=B', note('n'))).toBe(false)
    expect(matchesView('', note('n'))).toBe(true)
    expect(matchesView('folder=A', note('n', { deleted: true }))).toBe(false)
    expect(matchesView('deleted_only=true', note('n', { deleted: true }))).toBe(true)
    expect(matchesView('archived_only=true', note('n', { is_archived: true }))).toBe(true)
    expect(matchesView('archived_only=true&folder=B', note('n', { is_archived: true }))).toBe(false)
    expect(matchesView('folder=A', note('n', { is_archived: true }))).toBe(false)
    expect(matchesView('has_reminder=true', note('n', { reminder_at: '2030-01-01T00:00:00Z' }))).toBe(true)
    expect(matchesView('has_reminder=true', note('n'))).toBe(false)
    expect(matchesView('folder=A&completed=false', note('n', { completed: true }))).toBe(false)
  })
})

describe('view cache', () => {
  it('is fresh for 30 s and until marked stale', () => {
    let now = 0
    const cache = createViewCache({ now: () => now })
    cache.store('folder=A', [note('a')], null)
    expect(cache.isFresh('folder=A')).toBe(true)
    now = VIEW_FRESH_MS + 1
    expect(cache.isFresh('folder=A')).toBe(false)
    now = 0
    cache.store('folder=A', [note('a')], null)
    cache.markStale('folder=A')
    expect(cache.isFresh('folder=A')).toBe(false)
  })

  it('commit keeps the age', () => {
    let now = 0
    const cache = createViewCache({ now: () => now })
    cache.store('folder=A', [note('a')], null)
    now = 10_000
    cache.commit('folder=A', [note('a'), note('b')], null)
    expect(cache.entry('folder=A')!.at).toBe(0)
    expect(cache.entry('folder=A')!.value.todos).toHaveLength(2)
  })

  it('edits replace in place, moves remove from the source and mark the target stale', () => {
    const cache = createViewCache()
    cache.store('folder=A', [note('a'), note('b')], null)
    cache.store('folder=B', [note('c', { folder: 'B' })], null)
    cache.store('', [note('a'), note('b'), note('c', { folder: 'B' })], null)

    cache.propagate('a', note('a', { title: 'edited' }))
    expect(cache.entry('folder=A')!.value.todos[0]!.title).toBe('edited')
    expect(cache.entry('')!.value.todos[0]!.title).toBe('edited')

    cache.propagate('b', note('b', { folder: 'B' }))
    expect(cache.entry('folder=A')!.value.todos.map((t) => t.uuid)).toEqual(['a'])
    expect(cache.entry('folder=B')!.value.stale).toBe(true)
    expect(cache.entry('')!.value.todos.map((t) => t.uuid)).toEqual(['a', 'b', 'c'])
    expect(cache.entry('')!.value.stale).toBe(false)
  })

  it('a created note is prepended to folder lists and marks ordered views stale', () => {
    const cache = createViewCache()
    cache.store('folder=A', [note('a')], null)
    cache.store('has_reminder=true', [], null)
    cache.propagate('n', note('n', { reminder_at: '2030-01-01T00:00:00Z' }), { created: true })
    expect(cache.entry('folder=A')!.value.todos.map((t) => t.uuid)).toEqual(['n', 'a'])
    expect(cache.entry('folder=A')!.value.stale).toBe(false)
    expect(cache.entry('has_reminder=true')!.value.stale).toBe(true)
  })

  it('delete moves a note to trash; permanent delete removes it everywhere', () => {
    const cache = createViewCache()
    cache.store('folder=A', [note('a')], null)
    cache.store('deleted_only=true', [note('x', { deleted: true })], null)
    cache.propagate('a', note('a', { deleted: true }))
    expect(cache.entry('folder=A')!.value.todos).toHaveLength(0)
    expect(cache.entry('deleted_only=true')!.value.stale).toBe(true)
    cache.propagate('x', null)
    expect(cache.entry('deleted_only=true')!.value.todos).toHaveLength(0)
  })

  it('skips the view on screen', () => {
    const cache = createViewCache()
    cache.store('folder=A', [note('a')], null)
    cache.propagate('a', null, { skip: 'folder=A' })
    expect(cache.entry('folder=A')!.value.todos).toHaveLength(1)
  })

  it('keeps at most 12 views', () => {
    const cache = createViewCache()
    for (let i = 0; i < 15; i++) cache.store(`folder=${i}`, [], null)
    expect(cache.keys()).toHaveLength(12)
    expect(cache.has('folder=0')).toBe(false)
  })
})
