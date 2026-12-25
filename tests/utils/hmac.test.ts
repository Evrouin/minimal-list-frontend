import { describe, it, expect, vi } from 'vitest'
import { signRequest } from '~/utils/hmac'

describe('signRequest', () => {
  it('imports the HMAC key once and keeps signatures stable', async () => {
    const spy = vi.spyOn(crypto.subtle, 'importKey')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'))
    const a = await signRequest('GET', '/api/notes/?x=1', '', 'k-cache-test')
    const b = await signRequest('get', '/api/notes/', '', 'k-cache-test')
    vi.useRealTimers()
    expect(a).toEqual(b)
    expect(a.signature).toMatch(/^[0-9a-f]{64}$/)
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })
})
