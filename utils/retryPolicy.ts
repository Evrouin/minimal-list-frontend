/**
 * Request retry and rate-limit helpers shared by useApiFetch.
 *
 * Policy (FE-01, FE-08): only GET/HEAD are retried, once, on a network error or a 5xx other than
 * 503 (maintenance). Writes are never retried, because a timeout after the server committed would
 * create duplicates or advance a reminder twice. 429 is never retried inline.
 */

interface ErrorLike {
  name?: string
  cause?: unknown
  response?: { status?: number; headers?: Headers | Record<string, string> | null; _data?: unknown }
}

/** Upper bound for a Retry-After wait before an inline retry. */
export const MAX_INLINE_RETRY_WAIT_MS = 30_000
/** Wait assumed when a 429 carries no Retry-After header or retry_after field. */
export const DEFAULT_RETRY_AFTER_SECONDS = 60

export const isIdempotentMethod = (method?: string) => {
  const m = (method || 'GET').toUpperCase()
  return m === 'GET' || m === 'HEAD'
}

/** Status 0 means the request never got a response (network error or timeout). */
export const isRetryableStatus = (status: number) => status === 0 || (status >= 500 && status !== 503)

export const isAbortError = (err: unknown): boolean => {
  const e = err as ErrorLike | null
  if (!e) return false
  if (e.name === 'AbortError') return true
  return (e.cause as ErrorLike | undefined)?.name === 'AbortError'
}

const readHeader = (headers: Headers | Record<string, string> | null | undefined, name: string): string | null => {
  if (!headers) return null
  if (typeof (headers as Headers).get === 'function') return (headers as Headers).get(name)
  const record = headers as Record<string, string>
  return record[name] ?? record[name.toLowerCase()] ?? null
}

/**
 * Seconds to wait, from the `Retry-After` header (seconds or an HTTP date) or the body's
 * `retry_after` field. Null when neither is present or parseable.
 */
export const parseRetryAfter = (err: unknown, now = Date.now()): number | null => {
  const response = (err as ErrorLike | null)?.response
  if (!response) return null
  const header = readHeader(response.headers, 'Retry-After')
  if (header) {
    const seconds = Number(header)
    if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)
    const date = Date.parse(header)
    if (!Number.isNaN(date)) return Math.max(0, Math.ceil((date - now) / 1000))
  }
  const body = response._data as { retry_after?: unknown } | undefined
  const field = Number(body?.retry_after)
  if (body?.retry_after != null && Number.isFinite(field) && field >= 0) return Math.ceil(field)
  return null
}

/** 429, or a 403 whose body says `code: "rate_limited"` (older django-ratelimit views). */
export const isRateLimitResponse = (status: number, data?: unknown) =>
  status === 429 || (status === 403 && (data as { code?: unknown } | undefined)?.code === 'rate_limited')

/** Delay before the single retry: Retry-After when given (capped), otherwise 250–1000 ms of jitter. */
export const retryDelayMs = (err: unknown, random = Math.random): number => {
  const retryAfter = parseRetryAfter(err)
  if (retryAfter !== null) return Math.min(retryAfter * 1000, MAX_INLINE_RETRY_WAIT_MS)
  return 250 + Math.floor(random() * 750)
}

const statusOf = (err: unknown) => (err as ErrorLike | null)?.response?.status || 0

/**
 * Runs `fn`, retrying once for GET/HEAD on a network error or a retryable 5xx.
 * Aborted requests are never retried.
 */
export const withRetry = async <T>(fn: () => Promise<T>, method?: string, signal?: AbortSignal | null): Promise<T> => {
  try {
    return await fn()
  } catch (err) {
    if (!isIdempotentMethod(method) || signal?.aborted || isAbortError(err) || !isRetryableStatus(statusOf(err))) throw err
    await new Promise((r) => setTimeout(r, retryDelayMs(err)))
    if (signal?.aborted) throw err
    return fn()
  }
}
