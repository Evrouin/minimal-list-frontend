import { describe, it, expect, vi, afterEach } from 'vitest'
import { isRateLimitResponse, isRetryableStatus, parseRetryAfter, retryDelayMs, withRetry } from '~/utils/retryPolicy'

const httpError = (status: number, data: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  Object.assign(new Error(`http ${status}`), { response: { status, _data: data, headers: new Headers(headers) } })
const networkError = () => Object.assign(new Error('fetch failed'), { response: undefined })

describe('retry policy', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('retries only network errors and 5xx other than 503', () => {
    expect(isRetryableStatus(0)).toBe(true)
    expect(isRetryableStatus(500)).toBe(true)
    expect(isRetryableStatus(502)).toBe(true)
    expect(isRetryableStatus(503)).toBe(false)
    expect(isRetryableStatus(429)).toBe(false)
    expect(isRetryableStatus(404)).toBe(false)
  })

  it('retries a GET once after a 5xx with jitter', async () => {
    vi.useFakeTimers()
    const fn = vi.fn().mockRejectedValueOnce(httpError(500)).mockResolvedValueOnce('ok')
    const p = withRetry(fn, 'GET')
    await vi.advanceTimersByTimeAsync(1000)
    expect(await p).toBe('ok')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('gives up after one retry', async () => {
    vi.useFakeTimers()
    const fn = vi.fn().mockRejectedValue(httpError(502))
    const p = withRetry(fn, 'GET').catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(2000)
    expect(((await p) as { response: { status: number } }).response.status).toBe(502)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('retries a network error on HEAD', async () => {
    vi.useFakeTimers()
    const fn = vi.fn().mockRejectedValueOnce(networkError()).mockResolvedValueOnce('ok')
    const p = withRetry(fn, 'HEAD')
    await vi.advanceTimersByTimeAsync(1000)
    expect(await p).toBe('ok')
  })

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('never retries %s', async (method) => {
    const fn = vi.fn().mockRejectedValue(httpError(500))
    await expect(withRetry(fn, method)).rejects.toBeTruthy()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('does not retry 429, 503 or aborted requests', async () => {
    for (const err of [httpError(429), httpError(503), Object.assign(new Error('aborted'), { name: 'AbortError' })]) {
      const fn = vi.fn().mockRejectedValue(err)
      await expect(withRetry(fn, 'GET')).rejects.toBe(err)
      expect(fn).toHaveBeenCalledTimes(1)
    }
    const controller = new AbortController()
    controller.abort()
    const fn = vi.fn().mockRejectedValue(networkError())
    await expect(withRetry(fn, 'GET', controller.signal)).rejects.toBeTruthy()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('waits for Retry-After before the retry, capped at 30 s', async () => {
    vi.useFakeTimers()
    const fn = vi.fn().mockRejectedValueOnce(httpError(500, {}, { 'Retry-After': '5' })).mockResolvedValueOnce('ok')
    const p = withRetry(fn, 'GET')
    await vi.advanceTimersByTimeAsync(4900)
    expect(fn).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(200)
    expect(await p).toBe('ok')
    expect(retryDelayMs(httpError(500, {}, { 'Retry-After': '3600' }))).toBe(30_000)
  })

  it('jitter stays between 250 and 1000 ms', () => {
    expect(retryDelayMs(httpError(500), () => 0)).toBe(250)
    expect(retryDelayMs(httpError(500), () => 0.999)).toBeLessThan(1000)
  })
})

describe('Retry-After parsing', () => {
  it('reads the header in seconds', () => {
    expect(parseRetryAfter(httpError(429, {}, { 'Retry-After': '42' }))).toBe(42)
  })

  it('reads an HTTP date header', () => {
    const now = Date.parse('2025-01-01T00:00:00Z')
    expect(parseRetryAfter(httpError(429, {}, { 'Retry-After': 'Wed, 01 Jan 2025 00:00:30 GMT' }), now)).toBe(30)
  })

  it('falls back to the body retry_after field', () => {
    expect(parseRetryAfter(httpError(429, { retry_after: 12 }))).toBe(12)
  })

  it('returns null when neither is present', () => {
    expect(parseRetryAfter(httpError(429, { error: 'slow down' }))).toBeNull()
    expect(parseRetryAfter(networkError())).toBeNull()
  })

  it('treats a 403 with code rate_limited as a rate limit', () => {
    expect(isRateLimitResponse(429)).toBe(true)
    expect(isRateLimitResponse(403, { code: 'rate_limited' })).toBe(true)
    expect(isRateLimitResponse(403, { detail: 'forbidden' })).toBe(false)
  })
})
