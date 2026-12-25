import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref } from 'vue'

vi.stubGlobal('ref', ref)
const api = { exportNotes: vi.fn(), fetchTodos: vi.fn() }
vi.stubGlobal('useTodoApi', () => api)

const { fetchAllNotes } = await import('~/composables/useNotesExport')
const { useAuthApi } = await import('~/composables/useAuthApi')

const note = (uuid: string) => ({ uuid })

describe('export (A-07)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('uses the export endpoint', async () => {
    api.exportNotes.mockResolvedValue({ data: [note('a'), note('b')], count: 2 })
    expect((await fetchAllNotes(api as never)).map((n) => n.uuid)).toEqual(['a', 'b'])
    expect(api.fetchTodos).not.toHaveBeenCalled()
  })

  it('pages through active, archived and trash on a 404', async () => {
    api.exportNotes.mockRejectedValue(Object.assign(new Error('nf'), { statusCode: 404 }))
    api.fetchTodos.mockImplementation(async (params?: string, cursor?: string) => {
      if (cursor) return { data: [note('a2')], next: null }
      if (params === '') return { data: [note('a1')], next: 'http://api.test/api/notes/?cursor=2' }
      if (params === 'archived_only=true') return { data: [note('ar')], next: null }
      return { data: [note('tr'), note('a1')], next: null }
    })
    const all = await fetchAllNotes(api as never)
    expect(all.map((n) => n.uuid).sort()).toEqual(['a1', 'a2', 'ar', 'tr'])
  })

  it('does not fall back on other errors', async () => {
    api.exportNotes.mockRejectedValue(Object.assign(new Error('limited'), { statusCode: 429 }))
    await expect(fetchAllNotes(api as never)).rejects.toMatchObject({ statusCode: 429 })
  })
})

describe('sessions list (C-08)', () => {
  it('sends the refresh token in X-Refresh-Token, not the URL', async () => {
    const request = vi.fn().mockResolvedValue([])
    vi.stubGlobal('useApiFetch', () => ({ request }))
    await useAuthApi().listSessions('rt-123')
    expect(request).toHaveBeenCalledWith('/api/auth/sessions/', { headers: { 'X-Refresh-Token': 'rt-123' } })
  })

  it('falls back to the query param once when the header is blocked (no response)', async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("can't reach the server"), { statusCode: 0, network: true }))
      .mockResolvedValue([])
    vi.stubGlobal('useApiFetch', () => ({ request }))
    await useAuthApi().listSessions('rt-123')
    expect(request).toHaveBeenLastCalledWith('/api/auth/sessions/?refresh=rt-123')
    await useAuthApi().listSessions('rt-123')
    expect(request).toHaveBeenCalledTimes(3)
    expect(request).toHaveBeenLastCalledWith('/api/auth/sessions/?refresh=rt-123')
  })
})
