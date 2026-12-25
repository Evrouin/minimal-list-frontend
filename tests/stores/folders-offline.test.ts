import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia, defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Folder } from '~/types/folder'

vi.stubGlobal('defineStore', defineStore)
vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)

const mockApi = {
  fetchFolders: vi.fn(),
  createFolder: vi.fn(),
  updateFolder: vi.fn(),
  deleteFolder: vi.fn(),
  reorderFolders: vi.fn(),
}
vi.stubGlobal('useTodoApi', () => mockApi)

const { useFolderStore, PENDING_FOLDER_OPS_KEY, isTempFolderId } = await import('~/stores/folders')
vi.stubGlobal('useFolderStore', useFolderStore)
const { useFolders } = await import('~/composables/useFolders')

const makeFolder = (overrides: Partial<Folder> & { uuid: string; name: string }): Folder => ({
  is_default: false,
  order: 1,
  is_archived: false,
  note_count: 0,
  created_at: '2026-01-01T00:00:00Z',
  ...overrides,
})

const httpError = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode })

describe('offline folder queue', () => {
  const online = ref(false)

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()
    online.value = false
    const store = useFolderStore()
    store.folders = [makeFolder({ uuid: 'f-notes', name: 'notes', is_default: true }), makeFolder({ uuid: 'f-work', name: 'work' })]
  })

  it('queues a create offline with a temp id and persists it', async () => {
    const store = useFolderStore()
    const { createFolder } = useFolders({ online })

    const folder = await createFolder('ideas')

    expect(mockApi.createFolder).not.toHaveBeenCalled()
    expect(isTempFolderId(folder.uuid)).toBe(true)
    expect(store.customFolders.map((f) => f.name)).toEqual(['work', 'ideas'])
    const saved = JSON.parse(localStorage.getItem(PENDING_FOLDER_OPS_KEY)!)
    expect(saved).toEqual([expect.objectContaining({ type: 'create', tempId: folder.uuid, name: 'ideas' })])
  })

  it('rejects duplicate names and the folder limit locally while offline', async () => {
    const store = useFolderStore()
    const { createFolder } = useFolders({ online })
    await expect(createFolder('work')).rejects.toThrow('already exists')

    store.folders.push(...Array.from({ length: 19 }, (_, i) => makeFolder({ uuid: `c${i}`, name: `c${i}` })))
    await expect(createFolder('one too many')).rejects.toThrow('limit')
    expect(store.pendingOps).toHaveLength(0)
  })

  it('flushes in order and replaces the temp id with the server uuid', async () => {
    const store = useFolderStore()
    const { createFolder, renameFolder, flushPendingFolders } = useFolders({ online })
    const temp = await createFolder('ideas')
    await renameFolder('f-work', 'job')
    // renaming a pending folder edits its create op instead of queueing a rename
    await renameFolder(temp.uuid, 'ideas 2')
    expect(store.pendingOps.map((op) => op.type)).toEqual(['create', 'rename'])

    const calls: string[] = []
    mockApi.createFolder.mockImplementation(async (name: string) => {
      calls.push(`create:${name}`)
      return { data: makeFolder({ uuid: 'srv-1', name, order: 2 }) }
    })
    mockApi.updateFolder.mockImplementation(async (uuid: string, body: { name: string }) => {
      calls.push(`rename:${uuid}:${body.name}`)
      return { data: makeFolder({ uuid, name: body.name }) }
    })

    online.value = true
    await flushPendingFolders()

    expect(calls).toEqual(['create:ideas 2', 'rename:f-work:job'])
    expect(store.folders.some((f) => isTempFolderId(f.uuid))).toBe(false)
    expect(store.folders.find((f) => f.uuid === 'srv-1')!.name).toBe('ideas 2')
    expect(store.folders.find((f) => f.uuid === 'f-work')!.name).toBe('job')
    expect(store.pendingOps).toHaveLength(0)
    expect(localStorage.getItem(PENDING_FOLDER_OPS_KEY)).toBeNull()
  })

  it('rolls back and reports a create rejected by the server, then continues', async () => {
    const store = useFolderStore()
    const onSyncError = vi.fn()
    const { createFolder, renameFolder, flushPendingFolders } = useFolders({ online, onSyncError })
    await createFolder('taken')
    await renameFolder('f-work', 'job')
    mockApi.createFolder.mockRejectedValue(httpError(400, 'name: A folder with this name already exists.'))
    mockApi.updateFolder.mockResolvedValue({ data: makeFolder({ uuid: 'f-work', name: 'job' }) })

    online.value = true
    await flushPendingFolders()

    expect(store.folders.map((f) => f.name)).toEqual(['notes', 'job'])
    expect(onSyncError).toHaveBeenCalledWith('folder "taken" not created: name already exists')
    expect(store.pendingOps).toHaveLength(0)
  })

  it('restores the previous name when a queued rename is rejected', async () => {
    const store = useFolderStore()
    const onSyncError = vi.fn()
    const { renameFolder, flushPendingFolders } = useFolders({ online, onSyncError })
    // the name is free locally but taken on the server (created on another device)
    await renameFolder('f-work', 'job 2')
    await renameFolder('f-work', 'job')
    expect(store.pendingOps).toEqual([{ type: 'rename', uuid: 'f-work', name: 'job', previousName: 'work' }])
    mockApi.updateFolder.mockRejectedValue(httpError(400, 'already exists'))

    await flushPendingFolders()

    expect(store.folders.find((f) => f.uuid === 'f-work')!.name).toBe('work')
    expect(onSyncError).toHaveBeenCalledWith('folder not renamed to "job": name already exists')
  })

  it('keeps the queue on network or server errors', async () => {
    const store = useFolderStore()
    const { createFolder, flushPendingFolders } = useFolders({ online })
    await createFolder('ideas')
    mockApi.createFolder.mockRejectedValue(httpError(500, 'something went wrong'))

    await flushPendingFolders()

    expect(store.pendingOps).toHaveLength(1)
    expect(store.folders.some((f) => f.name === 'ideas')).toBe(true)
  })

  it('re-applies queued ops after a refetch and after reload', async () => {
    const { createFolder, renameFolder } = useFolders({ online })
    const temp = await createFolder('ideas')
    await renameFolder('f-work', 'job')

    // simulate a reload: new pinia, store re-reads localStorage
    setActivePinia(createPinia())
    const store = useFolderStore()
    mockApi.fetchFolders.mockResolvedValue({
      data: { folders: [makeFolder({ uuid: 'f-work', name: 'work' })], trash_count: 0, archive_count: 0 },
    })
    await store.fetchFolders()

    expect(store.folders.map((f) => [f.uuid, f.name])).toEqual([
      ['f-work', 'job'],
      [temp.uuid, 'ideas'],
    ])
  })

  it('defers delete to online but discards a pending folder locally', async () => {
    const store = useFolderStore()
    const { createFolder, deleteFolder } = useFolders({ online })
    const temp = await createFolder('ideas')

    await expect(deleteFolder('f-work')).rejects.toThrow('go online to delete')
    expect(mockApi.deleteFolder).not.toHaveBeenCalled()

    await deleteFolder(temp.uuid)
    expect(store.folders.some((f) => f.uuid === temp.uuid)).toBe(false)
    expect(store.pendingOps).toHaveLength(0)
  })

  it('goes straight to the API when online with an empty queue', async () => {
    online.value = true
    const store = useFolderStore()
    mockApi.createFolder.mockResolvedValue({ data: makeFolder({ uuid: 'srv-2', name: 'ideas' }) })
    const { createFolder } = useFolders({ online })

    await createFolder('ideas')

    expect(mockApi.createFolder).toHaveBeenCalledWith('ideas')
    expect(store.folders.some((f) => f.uuid === 'srv-2')).toBe(true)
    expect(store.pendingOps).toHaveLength(0)
  })
})
