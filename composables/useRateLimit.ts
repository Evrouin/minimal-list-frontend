import { ref, readonly } from 'vue'
import { DEFAULT_RETRY_AFTER_SECONDS } from '~/utils/retryPolicy'

/**
 * App-wide rate-limit state (FE-07, R-09). useApiFetch calls noteRateLimited() on every 429 (or a
 * 403 with code "rate_limited"). Until the wait passes, background work (list revalidation,
 * infinite scroll, the offline folder flush, reminder sync) checks isRateLimited() and skips.
 * One toast per limit window; later 429s inside the same window stay quiet.
 *
 *   const { rateLimited } = useRateLimit()   // reactive boolean, flips back when the wait ends
 */
const limitedUntil = ref(0)
const active = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null
let notifier: ((message: string) => void) | null = null
const endListeners = new Set<() => void>()

/** The toast host registers how to show the message (plugins/rate-limit.client.ts). */
export const setRateLimitNotifier = (fn: ((message: string) => void) | null) => {
  notifier = fn
}

export const rateLimitMessage = (seconds: number) => `too many requests. try again in ${seconds}s`

export const isRateLimited = (now = Date.now()) => now < limitedUntil.value

/** Seconds left in the current limit window (0 when not limited). */
export const rateLimitRemaining = (now = Date.now()) => Math.max(0, Math.ceil((limitedUntil.value - now) / 1000))

/** Runs `fn` once the current limit window ends. Returns an unsubscribe function. */
export const onRateLimitEnd = (fn: () => void) => {
  endListeners.add(fn)
  return () => endListeners.delete(fn)
}

/** Records a rate limit. Returns the wait in seconds that was applied. */
export const noteRateLimited = (retryAfter: number | null | undefined, now = Date.now()): number => {
  const seconds = retryAfter && retryAfter > 0 ? retryAfter : DEFAULT_RETRY_AFTER_SECONDS
  const until = now + seconds * 1000
  const newWindow = !isRateLimited(now)
  if (until > limitedUntil.value) limitedUntil.value = until
  active.value = true
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    active.value = false
    endListeners.forEach((fn) => fn())
  }, limitedUntil.value - now)
  if (newWindow) notifier?.(rateLimitMessage(rateLimitRemaining(now)))
  return seconds
}

/** Clears the state (logout, tests). */
export const resetRateLimit = () => {
  limitedUntil.value = 0
  active.value = false
  if (timer) clearTimeout(timer)
  timer = null
}

export const useRateLimit = () => ({ rateLimited: readonly(active), isRateLimited, rateLimitRemaining })
