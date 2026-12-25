import { readonly, ref } from 'vue'

/**
 * App-wide online state (FE-06). One module-level ref shared by every caller, so there is a
 * single set of listeners however many components use it.
 *
 * - Browser `online` / `offline` events and real API traffic drive the state: useApiFetch reports
 *   a network failure (no response) as offline and any response as online.
 * - No fixed polling. Only while offline and visible, /health/ is probed with backoff (5 s → 60 s).
 * - On visibility change (and app resume, see checkOnline) the state is re-checked.
 * - Any HTTP response from /health/, including 503 in maintenance, means the server is reachable.
 */
const online = ref(true)
let installed = false
let probeTimer: ReturnType<typeof setTimeout> | null = null
let probeDelay = 5000
let probing = false
const MIN_PROBE_MS = 5000
const MAX_PROBE_MS = 60_000

const isVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
const browserOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

const clearProbe = () => {
  if (probeTimer) clearTimeout(probeTimer)
  probeTimer = null
}

const healthUrl = () => `${String(useRuntimeConfig().public.authApiBase).replace('/api/auth', '')}/health/`

const scheduleProbe = () => {
  clearProbe()
  if (online.value || !isVisible()) return
  probeTimer = setTimeout(() => {
    probeTimer = null
    void probe()
  }, probeDelay)
  probeDelay = Math.min(probeDelay * 2, MAX_PROBE_MS)
}

const markOnline = () => {
  online.value = true
  probeDelay = MIN_PROBE_MS
  clearProbe()
}

const markOffline = () => {
  online.value = false
  scheduleProbe()
}

/** One HEAD /health/. Resolves to the new state. */
const probe = async (): Promise<boolean> => {
  if (browserOffline()) {
    markOffline()
    return false
  }
  if (probing) return online.value
  probing = true
  try {
    await $fetch(healthUrl(), { method: 'HEAD', timeout: 3000, retry: 0 })
    markOnline()
  } catch (e) {
    // A response (e.g. 503 maintenance) proves the server is reachable.
    if ((e as { response?: unknown })?.response) markOnline()
    else markOffline()
  } finally {
    probing = false
  }
  return online.value
}

/**
 * Re-checks after a visibility change or app resume. While online this costs nothing (the browser
 * flag is trusted); while offline it probes the server once and resumes the backoff.
 */
export const checkOnline = async () => {
  if (browserOffline()) {
    markOffline()
    return false
  }
  if (online.value) return true
  probeDelay = MIN_PROBE_MS
  return probe()
}

/** Called by useApiFetch: a request got no response at all. */
export const reportNetworkError = () => {
  if (!online.value) return
  markOffline()
}

/** Called by useApiFetch: a request got a response (any status). */
export const reportReachable = () => {
  if (!online.value) markOnline()
}

const install = () => {
  if (installed || typeof window === 'undefined') return
  installed = true
  online.value = !browserOffline()
  globalThis.addEventListener('online', () => {
    probeDelay = MIN_PROBE_MS
    void probe()
  })
  globalThis.addEventListener('offline', markOffline)
  document.addEventListener('visibilitychange', () => {
    if (isVisible()) void checkOnline()
    else clearProbe()
  })
}

export function useOnline() {
  install()
  return { online: readonly(online), checkOnline }
}

/** Test helper: forget listeners and timers. */
export const resetOnlineForTests = () => {
  clearProbe()
  online.value = true
  probeDelay = MIN_PROBE_MS
  probing = false
}
