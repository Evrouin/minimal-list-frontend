import type { Todo } from '~/types'

/** Pages through one list view (fallback for backends without the export endpoint). */
const collectPages = async (api: ReturnType<typeof useTodoApi>, params: string): Promise<Todo[]> => {
  const all: Todo[] = []
  let res = await api.fetchTodos(params)
  all.push(...(res?.data ?? []))
  // The 100-note cap bounds this; the page limit is a safety net.
  for (let page = 0; res?.next && page < 50; page++) {
    const next = new URL(res.next)
    res = await api.fetchTodos(undefined, next.pathname + next.search)
    all.push(...(res?.data ?? []))
  }
  return all
}

/**
 * Every note of the user: GET /api/notes/export/ (A-07), or on a 404 (older backend) the active,
 * archived and trash lists paged through.
 */
export const fetchAllNotes = async (api: ReturnType<typeof useTodoApi>): Promise<Todo[]> => {
  try {
    const res = await api.exportNotes()
    return res?.data ?? []
  } catch (e) {
    if ((e as { statusCode?: number })?.statusCode !== 404) throw e
  }
  const lists = await Promise.all(['', 'archived_only=true', 'deleted_only=true'].map((p) => collectPages(api, p)))
  const seen = new Set<string>()
  return lists.flat().filter((t) => !seen.has(t.uuid) && !!seen.add(t.uuid))
}

/**
 * Download all notes as JSON (settings › data, and the "export first" action in destructive dialogs).
 *   const { exportNotes, exporting } = useNotesExport()
 *   await exportNotes()   // resolves true on success
 */
export const useNotesExport = () => {
  const exporting = ref(false)
  const api = useTodoApi()

  const exportNotes = async () => {
    if (exporting.value) return false
    exporting.value = true
    try {
      const notes = await fetchAllNotes(api)
      const file = { exported_at: new Date().toISOString(), count: notes.length, data: notes }
      const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `minimal-list-export-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      return true
    } catch {
      return false
    } finally {
      exporting.value = false
    }
  }

  return { exportNotes, exporting }
}
