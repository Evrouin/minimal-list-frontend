import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const bio = vi.hoisted(() => ({
  native: true,
  enabled: true,
  promptResult: 'success' as 'success' | 'cancelled' | 'failed' | 'unavailable',
}))

vi.mock('~/utils/biometric', () => ({
  isNativeApp: () => bio.native,
  isBiometricEnabled: () => bio.native && bio.enabled,
  setBiometricEnabled: (v: boolean) => {
    bio.enabled = v
  },
  promptBiometric: vi.fn(async () => bio.promptResult),
}))

const refreshAccessToken = vi.fn()
const fetchProfile = vi.fn()
vi.stubGlobal('useApiFetch', () => ({ request: vi.fn(), refreshAccessToken }))
vi.stubGlobal('useAuthApi', () => ({ fetchProfile }))
vi.stubGlobal('useUndoToast', () => ({ flushAll: vi.fn() }))

const { useAuthStore } = await import('~/stores/auth')
const { promptBiometric } = await import('~/utils/biometric')

const b64url = (obj: unknown) => btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const jwt = (expInSeconds: number) => `h.${b64url({ exp: Math.floor(Date.now() / 1000) + expInSeconds })}.s`

const setTokens = (access: string, refresh: string) => localStorage.setItem('auth_tokens', JSON.stringify({ access, refresh }))

describe('auth store biometrics', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    bio.native = true
    bio.enabled = true
    bio.promptResult = 'success'
    fetchProfile.mockResolvedValue({ uuid: 'u1' })
  })

  it('needs an unlock only with an expired access token and a valid refresh token', () => {
    setTokens(jwt(-60), jwt(3600))
    setActivePinia(createPinia())
    expect(useAuthStore().needsBiometricUnlock()).toBe(true)

    setTokens(jwt(600), jwt(3600))
    setActivePinia(createPinia())
    expect(useAuthStore().needsBiometricUnlock()).toBe(false)

    setTokens(jwt(-60), jwt(-1))
    setActivePinia(createPinia())
    const store = useAuthStore()
    expect(store.canUseBiometrics).toBe(false)
    expect(store.needsBiometricUnlock()).toBe(false)
  })

  it('never applies on web or when disabled', () => {
    setTokens(jwt(-60), jwt(3600))
    bio.native = false
    setActivePinia(createPinia())
    expect(useAuthStore().needsBiometricUnlock()).toBe(false)

    bio.native = true
    bio.enabled = false
    setActivePinia(createPinia())
    expect(useAuthStore().needsBiometricUnlock()).toBe(false)
  })

  it('restores the session through the refresh path after a successful prompt', async () => {
    setTokens(jwt(-60), jwt(3600))
    setActivePinia(createPinia())
    const store = useAuthStore()

    const unlocked = await store.unlockWithBiometricsIfNeeded()

    expect(unlocked).toBe(true)
    expect(refreshAccessToken).toHaveBeenCalledWith({ redirect: false, biometricVerified: true })
    expect(store.biometricLocked).toBe(false)
    expect(store.user).toEqual({ uuid: 'u1' })
  })

  it('stays locked without refreshing when the prompt is cancelled, and does not re-prompt', async () => {
    setTokens(jwt(-60), jwt(3600))
    setActivePinia(createPinia())
    const store = useAuthStore()
    bio.promptResult = 'cancelled'

    expect(await store.unlockWithBiometricsIfNeeded()).toBe(false)
    expect(refreshAccessToken).not.toHaveBeenCalled()
    expect(store.biometricLocked).toBe(true)
    expect(store.isAuthenticated).toBe(false)

    expect(await store.unlockWithBiometricsIfNeeded()).toBe(false)
    expect(promptBiometric).toHaveBeenCalledTimes(1)
  })

  it('unlocks after a password login', async () => {
    setTokens(jwt(-60), jwt(3600))
    setActivePinia(createPinia())
    const store = useAuthStore()
    bio.promptResult = 'failed'
    await store.unlockWithBiometricsIfNeeded()
    expect(store.biometricLocked).toBe(true)

    store.saveTokens({ access: jwt(600), refresh: jwt(3600) })
    expect(store.biometricLocked).toBe(false)
    expect(store.isAuthenticated).toBe(true)
  })

  it('reports an expired session when the refresh token was rejected', async () => {
    setTokens(jwt(-60), jwt(3600))
    setActivePinia(createPinia())
    const store = useAuthStore()
    refreshAccessToken.mockImplementation(async () => {
      store.clearAuth()
      throw Object.assign(new Error('refresh failed'), { statusCode: 401 })
    })

    expect(await store.loginWithBiometrics()).toBe('session-expired')
  })

  it('disabling biometrics turns off every entry point', () => {
    setTokens(jwt(-60), jwt(3600))
    setActivePinia(createPinia())
    const store = useAuthStore()
    store.setBiometrics(false)
    expect(store.canUseBiometrics).toBe(false)
    expect(store.needsBiometricUnlock()).toBe(false)
  })
})
