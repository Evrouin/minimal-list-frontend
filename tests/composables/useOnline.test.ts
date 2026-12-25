import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const fetchMock = vi.fn()
vi.stubGlobal('$fetch', fetchMock)

const { useOnline, reportNetworkError, reportReachable, checkOnline, resetOnlineForTests } = await import('~/composables/useOnline')

const setVisibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}
const setNavigatorOnline = (value: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value })
}

describe('online singleton (FE-06)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock.mockReset()
    setNavigatorOnline(true)
    setVisibility('visible')
    resetOnlineForTests()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shares one state between callers and does not poll while online', async () => {
    const a = useOnline()
    const b = useOnline()
    expect(a.online).toBe(b.online)
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(a.online.value).toBe(true)
  })

  it('goes offline on a network failure and probes with backoff until reachable', async () => {
    const { online } = useOnline()
    fetchMock.mockRejectedValue(new Error('network'))
    reportNetworkError()
    expect(online.value).toBe(false)

    await vi.advanceTimersByTimeAsync(5000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(9000)
    expect(fetchMock).toHaveBeenCalledTimes(1) // next probe after 10 s
    await vi.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    fetchMock.mockResolvedValue(undefined)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(online.value).toBe(true)
    const calls = fetchMock.mock.calls.length
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(fetchMock).toHaveBeenCalledTimes(calls)
  })

  it('does not probe while hidden and checks again when visible', async () => {
    const { online } = useOnline()
    fetchMock.mockRejectedValue(new Error('network'))
    reportNetworkError()
    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(fetchMock).not.toHaveBeenCalled()

    fetchMock.mockResolvedValue(undefined)
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(online.value).toBe(true)
  })

  it('treats a 503 from /health/ as reachable (maintenance, not offline)', async () => {
    const { online } = useOnline()
    reportNetworkError()
    fetchMock.mockRejectedValue(Object.assign(new Error('503'), { response: { status: 503 } }))
    expect(await checkOnline()).toBe(true)
    expect(online.value).toBe(true)
  })

  it('follows browser offline/online events', async () => {
    const { online } = useOnline()
    setNavigatorOnline(false)
    globalThis.dispatchEvent(new Event('offline'))
    expect(online.value).toBe(false)
    setNavigatorOnline(true)
    fetchMock.mockResolvedValue(undefined)
    globalThis.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(online.value).toBe(true)
  })

  it('any API response marks the app online again', () => {
    const { online } = useOnline()
    reportNetworkError()
    reportReachable()
    expect(online.value).toBe(true)
  })
})
