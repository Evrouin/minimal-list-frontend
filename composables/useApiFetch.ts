import type { FetchError, RequestOptions } from '~/types/api'
import { isAbortError, isRateLimitResponse, parseRetryAfter, withRetry } from '~/utils/retryPolicy'
import { isRateLimited, noteRateLimited, rateLimitMessage } from '~/composables/useRateLimit'
import { reportNetworkError, reportReachable } from '~/composables/useOnline'
import { isJwtExpired } from '~/utils/jwt'

export interface ApiError {
  statusCode: number
  message: string
  field?: string
}

export interface RefreshOptions {
  /** Navigate to the login page when the refresh fails. Defaults to true. */
  redirect?: boolean
  /** Set only after a successful biometric prompt; allows refreshing while the session is biometric-locked. */
  biometricVerified?: boolean
}

const REFRESH_URL = '/api/auth/token/refresh/'

/** Error thrown for 429 (and rate-limited 403). `retryAfter` is in seconds. */
export interface RateLimitError extends Error {
  statusCode: 429
  code: 'rate_limited'
  retryAfter: number
}

/** Records the limit (pauses background work, one toast) and builds the error callers receive. */
const rateLimitError = (err: unknown): RateLimitError => {
  const retryAfter = noteRateLimited(parseRetryAfter(err))
  return Object.assign(new Error(rateLimitMessage(retryAfter)), {
    statusCode: 429 as const,
    code: 'rate_limited' as const,
    retryAfter,
  })
}

export const isRateLimitError = (e: unknown): e is RateLimitError => (e as { code?: string } | null)?.code === 'rate_limited'

const readTokens = (): { access?: string; refresh?: string } | null => {
  try {
    return JSON.parse(localStorage.getItem('auth_tokens') || 'null')
  } catch {
    return null
  }
}

let refreshPromise: Promise<string> | null = null

export const useApiFetch = () => {
  const config = useRuntimeConfig()
  const baseUrl = config.public.authApiBase.replace('/api/auth', '')
  const encryptionKey = config.public.encryptionKey as string
  const hmacKey = config.public.hmacKey as string

  /**
   * Low-level call: encrypts sensitive fields (auth endpoints), signs with HMAC,
   * sends, and decrypts the response. No 401 handling, so it never triggers a refresh.
   */
  const send = async <T>(url: string, opts: RequestOptions, accessToken?: string, retry = true): Promise<T> => {
    const headers: Record<string, string> = {}
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`

    const isAuthEndpoint = url.startsWith('/api/auth/')
    if (encryptionKey && isAuthEndpoint && opts.body && !(opts.body instanceof FormData)) {
      opts = { ...opts, body: await encryptSensitiveFields(opts.body as Record<string, unknown>, encryptionKey) }
    }

    if (hmacKey) {
      const body = opts.body instanceof FormData ? '' : opts.body ? JSON.stringify(opts.body) : ''
      const { signature, timestamp } = await signRequest((opts.method as string) || 'GET', url, body, hmacKey)
      headers['X-Signature'] = signature
      headers['X-Timestamp'] = timestamp
    }

    // retry: 0 turns off ofetch's own retry; withRetry is the only retry layer (GET/HEAD only).
    const doFetch = () =>
      $fetch(`${baseUrl}${url}`, {
        ...opts,
        headers: { ...headers, ...opts.headers },
        timeout: 15000,
        retry: 0,
      })
    let result: T
    try {
      result = (await (retry ? withRetry(doFetch, opts.method as string | undefined, opts.signal) : doFetch())) as T
      reportReachable()
    } catch (err) {
      // Feed the shared online state (FE-06): no response at all means offline, any status means reachable.
      if ((err as FetchError).response) reportReachable()
      else if (!opts.signal?.aborted && !isAbortError(err)) reportNetworkError()
      throw err
    }

    if (encryptionKey && isAuthEndpoint && result && typeof result === 'object') {
      result = (await decryptSensitiveFields(result as Record<string, unknown>, encryptionKey)) as T
    }
    return result
  }

  /**
   * Exchanges the stored refresh token for a new access token. Single-flight:
   * concurrent callers share one request. Stores the rotated refresh token.
   */
  const refreshAccessToken = async (options: RefreshOptions = {}): Promise<string> => {
    if (refreshPromise) return refreshPromise

    const tokens = readTokens()
    if (!tokens?.refresh) throw new Error('no refresh token')
    if (useAuthStore().biometricLocked && !options.biometricVerified) {
      throw Object.assign(new Error('biometric unlock required'), { statusCode: 401 })
    }

    refreshPromise = (async () => {
      try {
        // No Authorization header: an expired access token would make the refresh view return 401.
        const res = await send<{ access: string; refresh?: string }>(
          REFRESH_URL,
          { method: 'POST', body: { refresh: tokens.refresh } },
          undefined,
          false,
        )
        if (!res?.access) throw new Error('invalid refresh response')
        const newTokens = { ...tokens, access: res.access, refresh: res.refresh || tokens.refresh! }
        useAuthStore().saveTokens(newTokens)
        return res.access
      } catch (e: unknown) {
        const response = (e as FetchError).response
        // A rate-limited refresh keeps the session: the refresh token is still valid.
        if (isRateLimitResponse(response?.status ?? 0, response?._data)) throw rateLimitError(e)
        const { clearAuth } = useAuthStore()
        clearAuth()
        if (options.redirect !== false && globalThis.location.pathname !== '/auth/login') {
          navigateTo('/auth/login')
        }
        throw Object.assign(new Error('refresh failed'), { statusCode: 401 })
      } finally {
        refreshPromise = null
      }
    })()

    return refreshPromise
  }

  /**
   * FE-16: on resume / tab visible, refresh before the first request needs it when the access token
   * expires within `withinSeconds`. Shares the single in-flight refresh. Resolves true when it refreshed.
   * Never runs while biometric-locked, rate limited, or with an expired refresh token.
   */
  const refreshIfExpiringSoon = async (withinSeconds = 60): Promise<boolean> => {
    const tokens = readTokens()
    if (!tokens?.access || !tokens.refresh) return false
    if (!isJwtExpired(tokens.access, withinSeconds)) return false
    if (isJwtExpired(tokens.refresh) || useAuthStore().biometricLocked || isRateLimited()) return false
    await refreshAccessToken()
    return true
  }

  const parseErrorMessage = (data: Record<string, unknown> | undefined): string => {
    if (!data) return 'something went wrong'
    if (typeof data.detail === 'string') return data.detail
    if (typeof data.error === 'string') return data.error
    if (typeof data.message === 'string') return data.message
    const firstField = Object.entries(data).find(([, v]) => Array.isArray(v))
    if (firstField) return `${firstField[0]}: ${(firstField[1] as string[])[0]}`
    return 'something went wrong'
  }

  const handleErrorStatus = async <T>(
    err: FetchError,
    status: number,
    message: string,
    tokens: { refresh?: string } | null,
    url: string,
    opts: RequestOptions,
  ): Promise<T> => {
    // Checked first so a rate-limited 403 never reaches the auth-failure paths below.
    if (isRateLimitResponse(status, err.response?._data)) throw rateLimitError(err)
    if (status === 401 && tokens?.refresh && !opts._retried && url !== REFRESH_URL) {
      try {
        await refreshAccessToken()
      } catch (refreshErr: unknown) {
        if (isRateLimitError(refreshErr)) throw refreshErr
        throw Object.assign(new Error('session expired'), { statusCode: 401 })
      }
      return request<T>(url, { ...opts, _retried: true })
    }
    if (status === 503) {
      navigateTo('/maintenance')
      throw Object.assign(new Error('service unavailable'), { statusCode: 503 })
    }
    if (status >= 500) throw Object.assign(new Error(message), { statusCode: status })
    if (status === 401) {
      const { clearAuth } = useAuthStore()
      clearAuth()
      if (globalThis.location.pathname !== '/auth/login') navigateTo('/auth/login')
    }
    throw Object.assign(new Error(message), { statusCode: status })
  }

  const request = async <T>(url: string, opts: RequestOptions = {}): Promise<T> => {
    const tokens = readTokens()
    try {
      return await send<T>(url, opts, tokens?.access)
    } catch (err: unknown) {
      // Aborted by the caller: not an error to report, retry or refresh for.
      if (opts.signal?.aborted || isAbortError(err)) {
        throw Object.assign(new Error('aborted'), { name: 'AbortError', aborted: true, statusCode: 0 })
      }
      const error = err as FetchError
      // No response at all: network down, timeout, or a blocked CORS preflight.
      if (!error.response) throw Object.assign(new Error("can't reach the server"), { statusCode: 0, network: true })
      const status = error.response.status || 500
      const message = parseErrorMessage(error.response?._data)
      return handleErrorStatus<T>(error, status, message, tokens, url, opts)
    }
  }

  return { request, refreshAccessToken, refreshIfExpiringSoon }
}
