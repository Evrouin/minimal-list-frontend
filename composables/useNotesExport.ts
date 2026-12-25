/**
 * Download all notes as JSON (settings › data, and the "export first" action in destructive dialogs).
 *   const { exportNotes, exporting } = useNotesExport()
 *   await exportNotes()   // resolves true on success
 */
export const useNotesExport = () => {
  const exporting = ref(false)
  const { request } = useApiFetch()

  const exportNotes = async () => {
    if (exporting.value) return false
    exporting.value = true
    try {
      const notes = await request<unknown[]>('/api/notes/?limit=1000')
      const blob = new Blob([JSON.stringify(notes, null, 2)], { type: 'application/json' })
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
