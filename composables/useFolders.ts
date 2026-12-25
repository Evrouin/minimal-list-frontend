import type { Ref } from 'vue'
import type { PendingFolderOp } from '~/stores/folders'

const MAX_CUSTOM_FOLDERS = 20

export const OFFLINE_DELETE_MESSAGE = 'go online to delete'

// Maps API errors (or local validation codes) to the sidebar's inline messages.
export const folderErrorMessage = (e: unknown, fallback = 'something went wrong') => {
  const msg = (e as { message?: string })?.message?.toLowerCase() ?? ''
  if (msg.includes('duplicate') || msg.includes('already')) return 'name already exists'
  if (msg.includes('limit') || msg.includes('maximum') || msg.includes('20')) return `folder limit reached (${MAX_CUSTOM_FOLDERS})`
  return fallback
}

interface UseFoldersOptions {
  /** Online state from useOnline(); falls back to navigator.onLine. */
  online?: Readonly<Ref<boolean>>
  /** Called with a user-facing message when a queued op is rejected on replay. */
  onSyncError?: (message: string) => void
}

export const useFolders = (options: UseFoldersOptions = {}) => {
  const api = useTodoApi()
  const folderStore = useFolderStore()

  const isOffline = () => {
    if (options.online) return !options.online.value
    return typeof navigator !== 'undefined' && navigator.onLine === false
  }

  // While offline the server can't validate, so check duplicates and the limit locally.
  const validateLocally = (name: string, excludeUuid?: string) => {
    if (folderStore.folders.some((f) => f.uuid !== excludeUuid && f.name === name)) throw new Error('already exists')
    if (!excludeUuid && folderStore.customFolders.length >= MAX_CUSTOM_FOLDERS) throw new Error('limit')
  }

  const createFolder = async (name: string) => {
    // Queue when offline, or behind earlier queued ops so they replay in order.
    if (isOffline() || folderStore.pendingOps.length) {
      validateLocally(name)
      const folder = folderStore.queueCreate(name)
      if (!isOffline()) void flushPendingFolders()
      return folder
    }
    const res = await api.createFolder(name)
    const folder = res.data ?? res
    folderStore.folders.push(folder)
    return folder
  }

  const renameFolder = async (uuid: string, name: string) => {
    if (isOffline() || folderStore.isPendingFolder(uuid) || folderStore.pendingOps.length) {
      validateLocally(name, uuid)
      const folder = folderStore.queueRename(uuid, name)
      if (!isOffline()) void flushPendingFolders()
      return folder
    }
    const res = await api.updateFolder(uuid, { name })
    const folder = res.data ?? res
    const idx = folderStore.folders.findIndex((f) => f.uuid === uuid)
    if (idx !== -1) folderStore.folders[idx] = folder
    return folder
  }

  // Delete is deferred to online (spec); a folder that only exists locally can be discarded.
  const deleteFolder = async (uuid: string) => {
    if (folderStore.isPendingFolder(uuid)) {
      folderStore.discardPendingFolder(uuid)
      return
    }
    if (isOffline()) throw new Error(OFFLINE_DELETE_MESSAGE)
    await api.deleteFolder(uuid)
    useTodoStore().forgetFolder(uuid)
    folderStore.revalidateSoon()
    folderStore.folders = folderStore.folders.filter((f) => f.uuid !== uuid)
    if (folderStore.activeFolder?.uuid === uuid) folderStore.activeFolder = null
  }

  const reorderFolders = async (ordered: { uuid: string; order: number }[]) => {
    // Pending folders have no server id yet; their local order is kept.
    const persisted = ordered.filter(({ uuid }) => !folderStore.isPendingFolder(uuid))
    if (persisted.length) await api.reorderFolders(persisted)
    ordered.forEach(({ uuid, order }) => {
      const f = folderStore.folders.find((f) => f.uuid === uuid)
      if (f) f.order = order
    })
  }

  const archiveFolder = async (uuid: string) => {
    const folder = folderStore.folders.find((f) => f.uuid === uuid)
    await api.archiveFolder(uuid)
    const todoStore = useTodoStore()
    todoStore.markFolderArchived(uuid)
    todoStore.resyncReminders()
    folderStore.folders = folderStore.folders.filter((f) => f.uuid !== uuid)
    folderStore.invalidateArchivedFolders()
    if (folder) folderStore.archivedFolders.push(folder)
    if (folderStore.activeFolder?.uuid === uuid) folderStore.activeFolder = null
  }

  const unarchiveFolder = async (uuid: string) => {
    const res = await api.unarchiveFolder(uuid)
    const todoStore = useTodoStore()
    todoStore.forgetFolder(uuid)
    todoStore.resyncReminders()
    folderStore.invalidateArchivedFolders()
    folderStore.revalidateSoon()
    const folder = res.data ?? res
    folderStore.archivedFolders = folderStore.archivedFolders.filter((f) => f.uuid !== uuid)
    if (folder?.uuid) folderStore.folders.push(folder)
    return folder
  }

  // Replays the offline queue; permanent failures are rolled back by the store and reported here.
  function flushPendingFolders() {
    return folderStore.flushPendingOps((op: PendingFolderOp, e: unknown) => {
      const reason = folderErrorMessage(e, op.type === 'create' ? 'failed to create' : 'failed to rename')
      options.onSyncError?.(op.type === 'create' ? `folder "${op.name}" not created: ${reason}` : `folder not renamed to "${op.name}": ${reason}`)
    })
  }

  return { createFolder, renameFolder, deleteFolder, reorderFolders, archiveFolder, unarchiveFolder, flushPendingFolders }
}
