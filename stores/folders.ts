import type { Folder } from '~/types/folder'
import { isRateLimited } from '~/composables/useRateLimit'

// Offline folder queue (NFR): create/rename made while offline are applied optimistically,
// persisted in localStorage and replayed in order on reconnect. At most one op per folder:
// renaming a pending folder edits its create op, renaming twice edits the same rename op.
export type PendingFolderOp =
  | { type: 'create'; tempId: string; name: string; order: number; createdAt: string }
  | { type: 'rename'; uuid: string; name: string; previousName: string }

export const PENDING_FOLDER_OPS_KEY = 'folder-ops-pending'
export const TEMP_FOLDER_PREFIX = 'tmp-'
export const isTempFolderId = (id?: string | null) => !!id && id.startsWith(TEMP_FOLDER_PREFIX)

/** Minimal folder list from the last session, so boot can start the notes request before folders load. */
export const FOLDERS_SNAPSHOT_KEY = 'folders-snapshot'
export type FolderRef = Pick<Folder, 'uuid' | 'name' | 'is_default'>

export const readFoldersSnapshot = (): FolderRef[] => {
  if (typeof localStorage === 'undefined') return []
  try {
    const parsed = JSON.parse(localStorage.getItem(FOLDERS_SNAPSHOT_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.filter((f) => f && typeof f.uuid === 'string' && typeof f.name === 'string') : []
  } catch {
    return []
  }
}

/** Same lookup as setActiveFolderBySlug: no slug is the default notes folder. */
export const resolveFolderSlug = (folders: FolderRef[], slug: string | null): FolderRef | null => {
  if (!slug) return folders.find((f) => f.is_default && f.name === 'notes') ?? null
  return folders.find((f) => f.name === slug || f.uuid === slug) ?? null
}

type FolderListResponse = { folders?: Folder[]; trash_count?: number; archive_count?: number; results?: Folder[] } | Folder[]

const hasStorage = () => typeof localStorage !== 'undefined'

const loadPendingOps = (): PendingFolderOp[] => {
  if (!hasStorage()) return []
  try {
    const parsed = JSON.parse(localStorage.getItem(PENDING_FOLDER_OPS_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.filter((op) => op && (op.type === 'create' || op.type === 'rename')) : []
  } catch {
    return []
  }
}

const unwrap = <T>(res: unknown): T | undefined => {
  if (!res || typeof res !== 'object') return undefined
  return ((res as { data?: T }).data ?? res) as T
}

// Transient failures (network, server, rate limit, auth refresh) keep the op queued for a later retry.
const isTransientError = (e: unknown) => {
  const status = (e as { statusCode?: number })?.statusCode
  return !status || status >= 500 || status === 429 || status === 401
}

export const useFolderStore = defineStore('folders', () => {
  const folders = ref<Folder[]>([])
  const activeFolder = ref<Folder | null>(null)
  const loading = ref(false)

  const api = useTodoApi()

  const defaultFolders = computed(() => folders.value.filter((f) => f?.is_default))
  const customFolders = computed(() => folders.value.filter((f) => f && !f.is_default).sort((a, b) => a.order - b.order))

  const archivedFolders = ref<Folder[]>([])
  const trashCount = ref(0)
  const archiveCount = ref(0)

  const pendingOps = ref<PendingFolderOp[]>(loadPendingOps())
  const flushing = ref(false)

  const savePendingOps = () => {
    if (!hasStorage()) return
    if (pendingOps.value.length) localStorage.setItem(PENDING_FOLDER_OPS_KEY, JSON.stringify(pendingOps.value))
    else localStorage.removeItem(PENDING_FOLDER_OPS_KEY)
  }

  const isPendingFolder = (uuid?: string | null) => isTempFolderId(uuid)
  const hasPendingRename = (uuid: string) => pendingOps.value.some((op) => op.type === 'rename' && op.uuid === uuid)

  const tempFolderFromOp = (op: Extract<PendingFolderOp, { type: 'create' }>): Folder => ({
    uuid: op.tempId,
    name: op.name,
    is_default: false,
    order: op.order,
    is_archived: false,
    note_count: 0,
    created_at: op.createdAt,
  })

  // Re-apply queued ops on top of server data so a refetch doesn't drop optimistic changes.
  const applyPendingOps = () => {
    for (const op of pendingOps.value) {
      if (op.type === 'create') {
        if (!folders.value.some((f) => f.uuid === op.tempId)) folders.value.push(tempFolderFromOp(op))
      } else {
        const folder = folders.value.find((f) => f.uuid === op.uuid)
        if (folder) folder.name = op.name
      }
    }
  }

  let archivedFetchedAt = 0
  /** Archived folders; `maxAge` (ms) reuses a list loaded that recently. */
  const fetchArchivedFolders = async (options: { maxAge?: number } = {}) => {
    if (options.maxAge && archivedFetchedAt && Date.now() - archivedFetchedAt < options.maxAge) return
    const res = await api.fetchFolders(true)
    const data = unwrap<Folder[]>(res)
    archivedFolders.value = Array.isArray(data) ? data : []
    archivedFetchedAt = Date.now()
  }
  /** Archive/unarchive changed the archived list on the server. */
  const invalidateArchivedFolders = () => {
    archivedFetchedAt = 0
  }

  let revalidateTimer: ReturnType<typeof setTimeout> | null = null
  /**
   * FE-14: after a burst of note writes, refetch folders once (2 s after the last write) so counts
   * match the server. Skipped while rate limited.
   */
  const revalidateSoon = () => {
    if (revalidateTimer) clearTimeout(revalidateTimer)
    revalidateTimer = setTimeout(() => {
      revalidateTimer = null
      if (!isRateLimited()) void fetchFolders()
    }, 2000)
  }

  /** Logout: forget everything, including a scheduled revalidation. */
  const reset = () => {
    if (revalidateTimer) clearTimeout(revalidateTimer)
    revalidateTimer = null
    folders.value = []
    archivedFolders.value = []
    activeFolder.value = null
    trashCount.value = 0
    archiveCount.value = 0
    fetchedAt.value = 0
    archivedFetchedAt = 0
    if (hasStorage()) localStorage.removeItem(FOLDERS_SNAPSHOT_KEY)
  }

  let foldersRequest: Promise<void> | null = null
  /** When the folder list was last loaded (ms); used to skip revalidation of fresh data. */
  const fetchedAt = ref(0)

  /**
   * Loads the folder list with counts. Single-flight (FE-04): callers that arrive while a request
   * is in flight share it, so app.vue and the notes page never fetch twice at boot.
   */
  const fetchFolders = (): Promise<void> => {
    if (foldersRequest) return foldersRequest
    loading.value = true
    foldersRequest = (async () => {
      try {
        const response = await api.fetchFolders()
        const data = unwrap<FolderListResponse>(response)
        if (data && !Array.isArray(data) && data.folders) {
          folders.value = data.folders
          trashCount.value = data.trash_count ?? 0
          archiveCount.value = data.archive_count ?? 0
        } else {
          folders.value = Array.isArray(data) ? data : (data?.results ?? [])
        }
        fetchedAt.value = Date.now()
        if (hasStorage()) {
          const snapshot: FolderRef[] = folders.value.map(({ uuid, name, is_default }) => ({ uuid, name, is_default }))
          localStorage.setItem(FOLDERS_SNAPSHOT_KEY, JSON.stringify(snapshot))
        }
        applyPendingOps()
      } catch {
        /* silently fail — sidebar shows fallback */
      } finally {
        loading.value = false
        foldersRequest = null
      }
    })()
    return foldersRequest
  }

  const setActiveFolderBySlug = (slug: string | null) => {
    if (!slug) {
      activeFolder.value = folders.value.find((f) => f.is_default && f.name === 'notes') ?? null
      return
    }
    activeFolder.value = folders.value.find((f) => f.name === slug || f.uuid === slug) ?? null
  }

  const queueCreate = (name: string): Folder => {
    const tempId = `${TEMP_FOLDER_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const order = Math.max(0, ...customFolders.value.map((f) => f.order ?? 0)) + 1
    const op = { type: 'create' as const, tempId, name, order, createdAt: new Date().toISOString() }
    const folder = tempFolderFromOp(op)
    folders.value.push(folder)
    pendingOps.value.push(op)
    savePendingOps()
    return folder
  }

  const queueRename = (uuid: string, name: string): Folder | undefined => {
    const folder = folders.value.find((f) => f.uuid === uuid)
    if (!folder) return undefined
    if (isTempFolderId(uuid)) {
      const op = pendingOps.value.find((o) => o.type === 'create' && o.tempId === uuid)
      if (op) op.name = name
    } else {
      const op = pendingOps.value.find((o) => o.type === 'rename' && o.uuid === uuid)
      if (op) op.name = name
      else pendingOps.value.push({ type: 'rename', uuid, name, previousName: folder.name })
    }
    folder.name = name
    savePendingOps()
    return folder
  }

  // Delete a folder that only exists locally (never reached the server).
  const discardPendingFolder = (tempId: string) => {
    pendingOps.value = pendingOps.value.filter((op) => !(op.type === 'create' && op.tempId === tempId))
    folders.value = folders.value.filter((f) => f.uuid !== tempId)
    if (activeFolder.value?.uuid === tempId) activeFolder.value = null
    savePendingOps()
  }

  // Replays queued ops in order. Stops at the first transient error (retry on next reconnect);
  // permanent errors (duplicate name, folder limit, not found) roll that op back and are reported.
  const flushPendingOps = async (onError?: (op: PendingFolderOp, error: unknown) => void) => {
    // While rate limited the replay would only fail again; it resumes when the limit ends.
    if (flushing.value || isRateLimited()) return
    flushing.value = true
    try {
      while (pendingOps.value.length) {
        const op = pendingOps.value[0]!
        const sentName = op.name
        try {
          if (op.type === 'create') {
            const created = unwrap<Folder>(await api.createFolder(sentName))
            if (!created?.uuid) throw Object.assign(new Error('invalid response'), { statusCode: 500 })
            // A refetch during the request may already list the new folder; avoid duplicates.
            folders.value = folders.value.filter((f) => f.uuid !== created.uuid)
            const idx = folders.value.findIndex((f) => f.uuid === op.tempId)
            // Keep a name typed while the request was in flight; it becomes a rename op below.
            const local = { ...created, name: op.name }
            if (idx !== -1) folders.value[idx] = local
            else folders.value.push(local)
            if (activeFolder.value?.uuid === op.tempId) activeFolder.value = local
            if (op.name !== sentName) {
              pendingOps.value[0] = { type: 'rename', uuid: created.uuid, name: op.name, previousName: sentName }
              savePendingOps()
              continue
            }
          } else {
            const updated = unwrap<Folder>(await api.updateFolder(op.uuid, { name: sentName }))
            if (op.name !== sentName) continue
            const idx = folders.value.findIndex((f) => f.uuid === op.uuid)
            if (updated?.uuid && idx !== -1) folders.value[idx] = updated
          }
          pendingOps.value.shift()
          savePendingOps()
        } catch (e) {
          if (isTransientError(e)) break
          pendingOps.value.shift()
          savePendingOps()
          if (op.type === 'create') {
            folders.value = folders.value.filter((f) => f.uuid !== op.tempId)
            if (activeFolder.value?.uuid === op.tempId) activeFolder.value = null
          } else {
            const folder = folders.value.find((f) => f.uuid === op.uuid)
            if (folder) folder.name = op.previousName
          }
          onError?.(op, e)
        }
      }
    } finally {
      flushing.value = false
    }
  }

  return {
    folders,
    archivedFolders,
    activeFolder,
    loading,
    defaultFolders,
    customFolders,
    trashCount,
    archiveCount,
    pendingOps,
    flushing,
    fetchFolders,
    fetchedAt,
    fetchArchivedFolders,
    invalidateArchivedFolders,
    revalidateSoon,
    reset,
    setActiveFolderBySlug,
    isPendingFolder,
    hasPendingRename,
    queueCreate,
    queueRename,
    discardPendingFolder,
    flushPendingOps,
  }
})
