import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { signRequest } from '~/utils/hmac'
import { encryptField, decryptField, encryptSensitiveFields, decryptSensitiveFields } from '~/utils/crypto'

const HMAC_KEY = 'test-hmac-key'
const ENC_KEY = '0123456789abcdef0123456789abcdef'

const saveTokens = vi.fn((t: unknown) => localStorage.setItem('auth_tokens', JSON.stringify(t)))
const clearAuth = vi.fn(() => localStorage.removeItem('auth_tokens'))
const fetchMock = vi.fn()
const storeState = { biometricLocked: false }

vi.stubGlobal('signRequest', signRequest)
vi.stubGlobal('encryptSensitiveFields', encryptSensitiveFields)
vi.stubGlobal('decryptSensitiveFields', decryptSensitiveFields)
vi.stubGlobal('useAuthStore', () => ({
  saveTokens,
  clearAuth,
  get biometricLocked() {
    return storeState.biometricLocked
  },
}))
vi.stubGlobal('$fetch', fetchMock)

const { useApiFetch } = await import('~/composables/useApiFetch')
const rateLimit = await import('~/composables/useRateLimit')

const httpError = (status: number, data: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  Object.assign(new Error(`http ${status}`), { response: { status, _data: data, headers: new Headers(headers) } })

describe('useApiFetch token refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    storeState.biometricLocked = false
    vi.stubGlobal('useRuntimeConfig', () => ({
      public: { authApiBase: 'http://api.test/api/auth', hmacKey: HMAC_KEY, encryptionKey: ENC_KEY },
    }))
    localStorage.setItem('auth_tokens', JSON.stringify({ access: 'old-access', refresh: 'old-refresh' }))
  })

  afterEach(() => {
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://localhost:8000/api/auth', googleClientId: '' } }))
  })

  it('signs, encrypts and decrypts the refresh call and stores the rotated refresh token', async () => {
    fetchMock.mockImplementation(async () => ({
      access: await encryptField('new-access', ENC_KEY),
      refresh: await encryptField('new-refresh', ENC_KEY),
    }))

    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'))
    const { refreshAccessToken } = useApiFetch()
    const access = await refreshAccessToken()

    expect(access).toBe('new-access')
    expect(saveTokens).toHaveBeenCalledWith({ access: 'new-access', refresh: 'new-refresh' })

    const [url, opts] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://api.test/api/auth/token/refresh/')
    expect(opts.headers.Authorization).toBeUndefined()
    expect(opts.headers['X-Signature']).toMatch(/^[0-9a-f]{64}$/)
    expect(opts.headers['X-Timestamp']).toMatch(/^\d+$/)
    expect(opts.body.refresh).not.toBe('old-refresh')
    expect(await decryptField(opts.body.refresh, ENC_KEY)).toBe('old-refresh')

    const expected = await signRequest('POST', '/api/auth/token/refresh/', JSON.stringify(opts.body), HMAC_KEY)
    expect(opts.headers['X-Timestamp']).toBe(expected.timestamp)
    expect(opts.headers['X-Signature']).toBe(expected.signature)
    vi.useRealTimers()
  })

  it('keeps the old refresh token when the response has none', async () => {
    fetchMock.mockResolvedValue({ access: 'new-access' })
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://api.test/api/auth' } }))

    await useApiFetch().refreshAccessToken()
    expect(saveTokens).toHaveBeenCalledWith({ access: 'new-access', refresh: 'old-refresh' })
  })

  it('shares one in-flight refresh between concurrent callers', async () => {
    let resolve!: (v: unknown) => void
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)))
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://api.test/api/auth' } }))

    const { refreshAccessToken } = useApiFetch()
    const a = refreshAccessToken()
    const b = refreshAccessToken()
    resolve({ access: 'x', refresh: 'y' })

    expect(await a).toBe('x')
    expect(await b).toBe('x')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('clears auth without refreshing again when the refresh itself returns 401', async () => {
    fetchMock.mockRejectedValue(httpError(401, { detail: 'Token is blacklisted' }))

    await expect(useApiFetch().refreshAccessToken({ redirect: false })).rejects.toMatchObject({ statusCode: 401 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(clearAuth).toHaveBeenCalledTimes(1)
  })

  it('refreshes once on 401 and retries the original request with the new token', async () => {
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://api.test/api/auth' } }))
    fetchMock
      .mockRejectedValueOnce(httpError(401))
      .mockResolvedValueOnce({ access: 'new-access', refresh: 'new-refresh' })
      .mockResolvedValueOnce({ ok: true })

    const res = await useApiFetch().request('/api/notes/')

    expect(res).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock.mock.calls[1]![0]).toBe('http://api.test/api/auth/token/refresh/')
    expect(fetchMock.mock.calls[2]![1].headers.Authorization).toBe('Bearer new-access')
  })

  it('does not loop when the retried request is still unauthorized', async () => {
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://api.test/api/auth' } }))
    fetchMock
      .mockRejectedValueOnce(httpError(401))
      .mockResolvedValueOnce({ access: 'new-access', refresh: 'new-refresh' })
      .mockRejectedValueOnce(httpError(401))

    await expect(useApiFetch().request('/api/notes/')).rejects.toMatchObject({ statusCode: 401 })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('does not refresh silently while the session is biometric-locked', async () => {
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://api.test/api/auth' } }))
    storeState.biometricLocked = true
    const { refreshAccessToken } = useApiFetch()

    await expect(refreshAccessToken()).rejects.toMatchObject({ statusCode: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(clearAuth).not.toHaveBeenCalled()

    fetchMock.mockResolvedValue({ access: 'a', refresh: 'r' })
    expect(await refreshAccessToken({ biometricVerified: true })).toBe('a')
  })

  it('turns off ofetch retries and never retries a failed POST', async () => {
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://api.test/api/auth' } }))
    fetchMock.mockRejectedValue(httpError(500))

    await expect(useApiFetch().request('/api/notes/', { method: 'POST', body: { title: 'x' } })).rejects.toMatchObject({ statusCode: 500 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![1].retry).toBe(0)
  })

  it('retries a failed GET once', async () => {
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://api.test/api/auth' } }))
    vi.useFakeTimers()
    fetchMock.mockRejectedValueOnce(httpError(502)).mockResolvedValueOnce({ ok: true })

    const p = useApiFetch().request('/api/notes/')
    await vi.advanceTimersByTimeAsync(1000)
    expect(await p).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })
})

describe('useApiFetch rate limits', () => {
  const notifier = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    rateLimit.resetRateLimit()
    rateLimit.setRateLimitNotifier(notifier)
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://api.test/api/auth' } }))
    localStorage.setItem('auth_tokens', JSON.stringify({ access: 'a', refresh: 'r' }))
  })

  afterEach(() => {
    rateLimit.resetRateLimit()
    rateLimit.setRateLimitNotifier(null)
  })

  it('attaches retryAfter from the Retry-After header, does not retry, and toasts once', async () => {
    fetchMock.mockRejectedValue(httpError(429, { error: 'slow down', code: 'rate_limited', retry_after: 7 }, { 'Retry-After': '7' }))
    const { request } = useApiFetch()

    await expect(request('/api/notes/')).rejects.toMatchObject({ statusCode: 429, code: 'rate_limited', retryAfter: 7 })
    await expect(request('/api/notes/folders/')).rejects.toMatchObject({ statusCode: 429 })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(notifier).toHaveBeenCalledTimes(1)
    expect(notifier).toHaveBeenCalledWith('too many requests. try again in 7s')
    expect(rateLimit.isRateLimited()).toBe(true)
  })

  it('defaults to 60 s when the 429 has no Retry-After', async () => {
    fetchMock.mockRejectedValue(httpError(429, { error: 'slow down' }))
    await expect(useApiFetch().request('/api/notes/')).rejects.toMatchObject({ retryAfter: 60 })
  })

  it('treats a 403 with code rate_limited as a 429 and keeps the session', async () => {
    fetchMock.mockRejectedValue(httpError(403, { detail: 'rate limited', code: 'rate_limited' }))
    await expect(useApiFetch().request('/api/auth/profile/')).rejects.toMatchObject({ statusCode: 429 })
    expect(clearAuth).not.toHaveBeenCalled()
  })

  it('keeps the session when the token refresh is rate limited', async () => {
    fetchMock.mockRejectedValueOnce(httpError(401)).mockRejectedValueOnce(httpError(429, {}, { 'Retry-After': '30' }))
    await expect(useApiFetch().request('/api/notes/')).rejects.toMatchObject({ statusCode: 429, retryAfter: 30 })
    expect(clearAuth).not.toHaveBeenCalled()
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('shows a new toast after the limit window ends', () => {
    vi.useFakeTimers()
    rateLimit.noteRateLimited(2)
    rateLimit.noteRateLimited(2)
    expect(notifier).toHaveBeenCalledTimes(1)
    const ended = vi.fn()
    rateLimit.onRateLimitEnd(ended)
    vi.advanceTimersByTime(2100)
    expect(ended).toHaveBeenCalled()
    expect(rateLimit.isRateLimited()).toBe(false)
    rateLimit.noteRateLimited(2)
    expect(notifier).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('reports an aborted request as aborted without retrying, toasting or refreshing', async () => {
    const controller = new AbortController()
    fetchMock.mockImplementation(async () => {
      controller.abort()
      throw Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' })
    })
    await expect(useApiFetch().request('/api/notes/', { signal: controller.signal })).rejects.toMatchObject({ aborted: true, statusCode: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(notifier).not.toHaveBeenCalled()
    expect(clearAuth).not.toHaveBeenCalled()
  })
})

describe('network errors', () => {
  it('reports a request without any response as a network error, retried once for GET', async () => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    localStorage.setItem('auth_tokens', JSON.stringify({ access: 'a', refresh: 'r' }))
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://api.test/api/auth' } }))
    fetchMock.mockRejectedValue(new Error('fetch failed'))
    const p = useApiFetch().request('/api/notes/').catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await p).toMatchObject({ statusCode: 0, network: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })
})

describe('proactive refresh (FE-16)', () => {
  const b64url = (obj: unknown) => btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const jwt = (expInSeconds: number) => `h.${b64url({ exp: Math.floor(Date.now() / 1000) + expInSeconds })}.s`

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    rateLimit.resetRateLimit()
    storeState.biometricLocked = false
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { authApiBase: 'http://api.test/api/auth' } }))
  })

  it('refreshes when the access token expires within 60 s', async () => {
    localStorage.setItem('auth_tokens', JSON.stringify({ access: jwt(30), refresh: jwt(3600) }))
    fetchMock.mockResolvedValue({ access: 'new', refresh: 'r2' })
    expect(await useApiFetch().refreshIfExpiringSoon(60)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does nothing while the access token is still good', async () => {
    localStorage.setItem('auth_tokens', JSON.stringify({ access: jwt(600), refresh: jwt(3600) }))
    expect(await useApiFetch().refreshIfExpiringSoon(60)).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shares one refresh between concurrent resumes', async () => {
    localStorage.setItem('auth_tokens', JSON.stringify({ access: jwt(10), refresh: jwt(3600) }))
    let resolve!: (v: unknown) => void
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)))
    const { refreshIfExpiringSoon } = useApiFetch()
    const a = refreshIfExpiringSoon()
    const b = refreshIfExpiringSoon()
    resolve({ access: 'x', refresh: 'y' })
    await Promise.all([a, b])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('skips while biometric-locked or with an expired refresh token', async () => {
    localStorage.setItem('auth_tokens', JSON.stringify({ access: jwt(-10), refresh: jwt(-1) }))
    expect(await useApiFetch().refreshIfExpiringSoon()).toBe(false)
    localStorage.setItem('auth_tokens', JSON.stringify({ access: jwt(-10), refresh: jwt(3600) }))
    storeState.biometricLocked = true
    expect(await useApiFetch().refreshIfExpiringSoon()).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
