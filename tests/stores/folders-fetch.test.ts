import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia, defineStore } from 'pinia'
import { computed, ref } from 'vue'

vi.stubGlobal('defineStore', defineStore)
vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)

const mockApi = { fetchFolders: vi.fn() }
vi.stubGlobal('useTodoApi', () => mockApi)

const { useFolderStore } = await import('~/stores/folders')

describe('fetchFolders single-flight (FE-04)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('shares one request between concurrent callers', async () => {
    let resolve!: (v: unknown) => void
    mockApi.fetchFolders.mockReturnValue(new Promise((r) => (resolve = r)))
    const store = useFolderStore()

    const a = store.fetchFolders()
    const b = store.fetchFolders()
    resolve({ data: { folders: [{ uuid: 'f1', name: 'notes', is_default: true }], trash_count: 2, archive_count: 1 } })
    await Promise.all([a, b])

    expect(mockApi.fetchFolders).toHaveBeenCalledTimes(1)
    expect(store.folders).toHaveLength(1)
    expect(store.trashCount).toBe(2)
    expect(store.fetchedAt).toBeGreaterThan(0)
  })

  it('starts a new request once the previous one settled', async () => {
    mockApi.fetchFolders.mockResolvedValue({ data: [] })
    const store = useFolderStore()
    await store.fetchFolders()
    await store.fetchFolders()
    expect(mockApi.fetchFolders).toHaveBeenCalledTimes(2)
  })

  it('a failed request does not block the next one', async () => {
    mockApi.fetchFolders.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ data: [{ uuid: 'f1', name: 'x' }] })
    const store = useFolderStore()
    await store.fetchFolders()
    await store.fetchFolders()
    expect(store.folders).toHaveLength(1)
  })
})
