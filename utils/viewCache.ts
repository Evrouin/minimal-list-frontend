import type { Todo } from '~/types'
import { createLru } from './lru'

/**
 * Stale-while-revalidate cache of note lists, one entry per view (FE-03, frontend-requests.md §3).
 *
 * A view key is the list query string, e.g. `folder=<uuid>`, `has_reminder=true`,
 * `deleted_only=true`, `archived_only=true&folder=<uuid>`, or '' (every active note).
 * Entries hold the loaded pages and the cursor. They render instantly on view enter and are
 * revalidated when older than VIEW_FRESH_MS or marked stale.
 *
 * Writes keep entries correct in place instead of clearing everything:
 *   - a changed note is replaced in views it still belongs to and removed from views it left;
 *   - a view it newly belongs to is marked stale (its position there is unknown), except that a
 *     newly created note is prepended to plain folder lists, where new notes go first.
 */
export const VIEW_CACHE_SIZE = 12
export const VIEW_FRESH_MS = 30_000

export interface ViewEntry {
  todos: Todo[]
  cursor: string | null
  stale: boolean
}

export type ListFilter = 'all' | 'active' | 'completed' | 'deleted' | 'archived'

/** The list query (and view key) for a folder and filter, as sent to GET /api/notes/. */
export const listParamsFor = (folder: { uuid: string; name: string; is_default?: boolean } | null, filter: ListFilter = 'all'): string => {
  if (folder?.is_default && folder.name === 'reminders') return 'has_reminder=true'
  const folderParam = folder ? `folder=${folder.uuid}` : ''
  switch (filter) {
    case 'active':
      return [folderParam, 'completed=false'].filter(Boolean).join('&')
    case 'completed':
      return [folderParam, 'completed=true'].filter(Boolean).join('&')
    case 'deleted':
      return 'deleted_only=true'
    default:
      return folderParam
  }
}

/** Whether `note` belongs in the list for `key`. Mirrors the backend list filters. */
export const matchesView = (key: string, note: Todo): boolean => {
  const p = new URLSearchParams(key)
  if (p.has('search')) return false
  if (p.get('deleted_only') === 'true') return !!note.deleted
  if (note.deleted) return false
  const folder = p.get('folder')
  if (p.get('archived_only') === 'true') return !!note.is_archived && (!folder || note.folder === folder)
  if (note.is_archived) return false
  if (p.get('has_reminder') === 'true') return !!note.reminder_at
  if (folder && note.folder !== folder) return false
  const completed = p.get('completed')
  if (completed === 'true') return !!note.completed
  if (completed === 'false') return !note.completed
  return true
}

/** Lists where a new note goes first (ordered by order_id, newest first). */
const prependsNewNotes = (key: string) => {
  const p = new URLSearchParams(key)
  return !p.has('has_reminder') && !p.has('deleted_only') && !p.has('archived_only') && !p.has('search')
}

export const createViewCache = (options: { now?: () => number } = {}) => {
  const lru = createLru<ViewEntry>({ max: VIEW_CACHE_SIZE, now: options.now })
  const now = options.now ?? Date.now

  const clone = (list: Todo[]) => list.map((t) => ({ ...t }))

  /** Every entry except `skip` (the view on screen, which the store edits directly). */
  const others = (skip: string | null) => lru.keys().filter((k) => k !== skip)

  return {
    entry: lru.entry,
    has: lru.has,
    keys: lru.keys,
    delete: lru.delete,
    clear: lru.clear,

    /** True when the entry exists, is not marked stale and was fetched within VIEW_FRESH_MS. */
    isFresh: (key: string) => {
      const e = lru.peek(key)
      return !!e && !e.value.stale && now() - e.at < VIEW_FRESH_MS
    },

    /** Stores a server response (resets the age). */
    store: (key: string, todos: Todo[], cursor: string | null) => lru.set(key, { todos: clone(todos), cursor, stale: false }),

    /** Saves local edits of the view on screen without changing its age. */
    commit: (key: string, todos: Todo[], cursor: string | null) => {
      const e = lru.peek(key)
      if (e) lru.update(key, { ...e.value, todos: clone(todos), cursor })
    },

    markStale: (key: string) => {
      const e = lru.peek(key)
      if (e) e.value.stale = true
    },

    markStaleWhere: (keyPredicate: (key: string) => boolean, skip: string | null = null) => {
      for (const k of others(skip)) if (keyPredicate(k)) lru.peek(k)!.value.stale = true
    },

    markAllStale: (skip: string | null = null) => {
      for (const k of others(skip)) lru.peek(k)!.value.stale = true
    },

    /**
     * Applies a note's new state (or its removal, when `note` is null) to every cached view
     * except `skip`.
     */
    propagate: (uuid: string, note: Todo | null, opts: { skip?: string | null; created?: boolean } = {}) => {
      for (const k of others(opts.skip ?? null)) {
        const e = lru.peek(k)!.value
        const index = e.todos.findIndex((t) => t.uuid === uuid)
        const belongs = !!note && matchesView(k, note)
        if (index !== -1) {
          if (belongs) e.todos[index] = { ...note!, editing: false }
          else e.todos.splice(index, 1)
        } else if (belongs) {
          if (opts.created && prependsNewNotes(k)) e.todos.unshift({ ...note!, editing: false })
          else e.stale = true
        }
      }
    },

    /** Merges `patch` into every cached copy of the note, e.g. new order ids after a reorder. */
    patch: (uuid: string, patch: Partial<Todo>, skip: string | null = null) => {
      for (const k of others(skip)) {
        const e = lru.peek(k)!.value
        const index = e.todos.findIndex((t) => t.uuid === uuid)
        if (index !== -1) e.todos[index] = { ...e.todos[index]!, ...patch }
      }
    },

    /** Drops views matching `predicate(key)` and removes matching notes from the rest. */
    dropWhere: (keyPredicate: (key: string) => boolean, notePredicate: (t: Todo) => boolean, skip: string | null = null) => {
      for (const k of others(skip)) {
        if (keyPredicate(k)) {
          lru.delete(k)
          continue
        }
        const e = lru.peek(k)!.value
        const before = e.todos.length
        e.todos = e.todos.filter((t) => !notePredicate(t))
        if (e.todos.length !== before) e.stale = true
      }
    },
  }
}

export type ViewCache = ReturnType<typeof createViewCache>

/** Helpers to classify view keys. */
export const viewFolder = (key: string) => new URLSearchParams(key).get('folder')
export const isArchiveView = (key: string) => new URLSearchParams(key).get('archived_only') === 'true'
export const isTrashView = (key: string) => new URLSearchParams(key).get('deleted_only') === 'true'
