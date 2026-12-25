import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const refreshAccessToken = vi.fn()
const fetchProfile = vi.fn()
vi.stubGlobal('useApiFetch', () => ({ request: vi.fn(), refreshAccessToken }))
vi.stubGlobal('useAuthApi', () => ({ fetchProfile }))
vi.stubGlobal('useUndoToast', () => ({ flushAll: vi.fn() }))

const { useAuthStore } = await import('~/stores/auth')

describe('auth store fetchProfile (FE-09, FE-15)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    localStorage.setItem('auth_tokens', JSON.stringify({ access: 'a', refresh: 'r' }))
    setActivePinia(createPinia())
  })

  it.each([
    ['429', { statusCode: 429, code: 'rate_limited', retryAfter: 30 }],
    ['500', { statusCode: 500 }],
    ['network', { statusCode: 0 }],
  ])('does not refresh the token or refetch on a %s error', async (_label, err) => {
    fetchProfile.mockRejectedValue(Object.assign(new Error('failed'), err))
    const store = useAuthStore()
    await expect(store.fetchProfile()).rejects.toMatchObject(err)
    expect(fetchProfile).toHaveBeenCalledTimes(1)
    expect(refreshAccessToken).not.toHaveBeenCalled()
  })

  it('keeps the loaded profile when a later fetch fails', async () => {
    fetchProfile.mockResolvedValueOnce({ uuid: 'u1' }).mockRejectedValueOnce(Object.assign(new Error('x'), { statusCode: 503 }))
    const store = useAuthStore()
    await store.fetchProfile()
    await expect(store.fetchProfile()).rejects.toBeTruthy()
    expect(store.user).toEqual({ uuid: 'u1' })
  })

  it('skips the request while the profile is newer than maxAge', async () => {
    fetchProfile.mockResolvedValue({ uuid: 'u1' })
    const store = useAuthStore()
    await store.fetchProfile()
    await store.fetchProfile({ maxAge: 60_000 })
    expect(fetchProfile).toHaveBeenCalledTimes(1)
    await store.fetchProfile()
    expect(fetchProfile).toHaveBeenCalledTimes(2)
  })
})
