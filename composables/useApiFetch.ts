import type { FetchError, RequestOptions } from '~/types/api'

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

const isRetryable = (status: number) => (status >= 500 && status !== 503) || status === 0

const withRetry = async <T>(fn: () => Promise<T>, retries = 2): Promise<T> => {
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn()
    } catch (err) {
      const status = (err as FetchError).response?.status || 0
      if (i === retries || !isRetryable(status)) throw err
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i))
    }
  }
  throw new Error('unreachable')
}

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

    const doFetch = () =>
      $fetch(`${baseUrl}${url}`, {
        ...opts,
        headers: { ...headers, ...opts.headers },
        timeout: 15000,
      })
    let result = (await (retry ? withRetry(doFetch) : doFetch())) as T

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
        const refreshStatus = (e as FetchError).response?.status
        if (refreshStatus === 429) {
          throw Object.assign(new Error('too many requests. try again later.'), { statusCode: 429 })
        }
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
    status: number,
    message: string,
    tokens: { refresh?: string } | null,
    url: string,
    opts: RequestOptions,
  ): Promise<T> => {
    if (status === 401 && tokens?.refresh && !opts._retried && url !== REFRESH_URL) {
      try {
        await refreshAccessToken()
      } catch (refreshErr: unknown) {
        if ((refreshErr as ApiError)?.statusCode === 429)
          throw Object.assign(new Error('too many requests. try again later.'), { statusCode: 429 })
        throw Object.assign(new Error('session expired'), { statusCode: 401 })
      }
      return request<T>(url, { ...opts, _retried: true })
    }
    if (status === 429) throw Object.assign(new Error('too many requests. try again later.'), { statusCode: 429 })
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
      const error = err as FetchError
      const status = error.response?.status || 500
      const message = parseErrorMessage(error.response?._data)
      return handleErrorStatus<T>(status, message, tokens, url, opts)
    }
  }

  return { request, refreshAccessToken }
}
