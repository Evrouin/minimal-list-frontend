import { readFoldersSnapshot, resolveFolderSlug } from '~/stores/folders'
import { listParamsFor } from '~/utils/viewCache'

/**
 * FE-05: start the boot requests in parallel. The auth middleware loads the profile; this plugin
 * runs before it and starts the folder list and, on the notes page, the first notes page. The
 * folder for that request comes from the last session's folder list, so it needs no folder round
 * trip. app.vue and pages/index.vue join these requests (single-flight / same view key).
 * Skipped when the session is locked behind biometrics or the app is in maintenance mode.
 */
export default defineNuxtPlugin(() => {
  if (useRuntimeConfig().public.maintenanceMode) return
  const authStore = useAuthStore()
  if (!authStore.isAuthenticated || authStore.needsBiometricUnlock()) return

  void useFolderStore().fetchFolders()

  if (globalThis.location.pathname !== '/') return
  const slug = new URLSearchParams(globalThis.location.search).get('folder')
  const folder = resolveFolderSlug(readFoldersSnapshot(), slug)
  if (folder) void useTodoStore().prefetchNotes(listParamsFor(folder))
})
