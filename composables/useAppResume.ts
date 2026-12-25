import { isRateLimited } from '~/composables/useRateLimit'
import { checkOnline } from '~/composables/useOnline'

/** Views whose list is revalidated on resume. */
const LIST_PATHS = new Set(['/', '/trash', '/archive'])
/** Revalidate lists only after being away at least this long. */
export const RESUME_REVALIDATE_AFTER_MS = 60_000
/** Folders newer than this are not refetched on resume. */
const FOLDERS_FRESH_MS = 60_000

/**
 * FE-16: what happens when the tab becomes visible or the Android app resumes.
 * 1. Re-check the online state (no request while online).
 * 2. Refresh the access token if it expires within 60 s (one in flight), so the first action does
 *    not pay 401 → refresh → retry. Skipped while the session waits for a biometric unlock.
 * 3. After at least 60 s away: revalidate the list on screen (cache rules apply), folders when older
 *    than 60 s, and on Android the reminder sync when its 6 h window passed.
 * Nothing runs while rate limited.
 */
export const handleResume = async (hiddenForMs: number, path: string) => {
  const online = await checkOnline()
  const authStore = useAuthStore()
  if (!online || !authStore.isAuthenticated || authStore.needsBiometricUnlock() || isRateLimited()) return
  try {
    await useApiFetch().refreshIfExpiringSoon(60)
  } catch {
    return // refresh failed: useApiFetch already signed out or the limit toast showed
  }
  if (hiddenForMs < RESUME_REVALIDATE_AFTER_MS) return
  const todoStore = useTodoStore()
  const folderStore = useFolderStore()
  if (LIST_PATHS.has(path)) void todoStore.revalidate()
  if (Date.now() - folderStore.fetchedAt > FOLDERS_FRESH_MS) void folderStore.fetchFolders()
  void todoStore.resyncReminders({ force: false })
}
