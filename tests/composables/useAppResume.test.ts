import { describe, it, expect, beforeEach, vi } from 'vitest'

const online = vi.hoisted(() => ({ value: true }))
vi.mock('~/composables/useOnline', () => ({ checkOnline: vi.fn(async () => online.value) }))

const auth = { isAuthenticated: true, needsBiometricUnlock: vi.fn(() => false) }
const todoStore = { revalidate: vi.fn(), resyncReminders: vi.fn() }
const folderStore = { fetchedAt: 0, fetchFolders: vi.fn() }
const refreshIfExpiringSoon = vi.fn(async () => false)
vi.stubGlobal('useAuthStore', () => auth)
vi.stubGlobal('useTodoStore', () => todoStore)
vi.stubGlobal('useFolderStore', () => folderStore)
vi.stubGlobal('useApiFetch', () => ({ refreshIfExpiringSoon }))

const { handleResume } = await import('~/composables/useAppResume')
const { noteRateLimited, resetRateLimit } = await import('~/composables/useRateLimit')

describe('resume handling (FE-16)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetRateLimit()
    online.value = true
    auth.isAuthenticated = true
    auth.needsBiometricUnlock.mockReturnValue(false)
    folderStore.fetchedAt = 0
  })

  it('refreshes a token close to expiry, then revalidates after a long absence', async () => {
    await handleResume(5 * 60_000, '/')
    expect(refreshIfExpiringSoon).toHaveBeenCalledWith(60)
    expect(todoStore.revalidate).toHaveBeenCalled()
    expect(folderStore.fetchFolders).toHaveBeenCalled()
    expect(todoStore.resyncReminders).toHaveBeenCalledWith({ force: false })
  })

  it('a short absence only checks the token', async () => {
    await handleResume(10_000, '/')
    expect(refreshIfExpiringSoon).toHaveBeenCalled()
    expect(todoStore.revalidate).not.toHaveBeenCalled()
    expect(folderStore.fetchFolders).not.toHaveBeenCalled()
  })

  it('does not revalidate lists on other pages, nor fresh folders', async () => {
    folderStore.fetchedAt = Date.now()
    await handleResume(5 * 60_000, '/settings')
    expect(todoStore.revalidate).not.toHaveBeenCalled()
    expect(folderStore.fetchFolders).not.toHaveBeenCalled()
  })

  it.each([
    ['offline', () => (online.value = false)],
    ['biometric lock pending', () => auth.needsBiometricUnlock.mockReturnValue(true)],
    ['logged out', () => (auth.isAuthenticated = false)],
    ['rate limited', () => noteRateLimited(30)],
  ])('does nothing when %s', async (_label, setup) => {
    setup()
    await handleResume(5 * 60_000, '/')
    expect(refreshIfExpiringSoon).not.toHaveBeenCalled()
    expect(todoStore.revalidate).not.toHaveBeenCalled()
  })

  it('stops when the refresh fails', async () => {
    refreshIfExpiringSoon.mockRejectedValueOnce(new Error('refresh failed'))
    await handleResume(5 * 60_000, '/')
    expect(todoStore.revalidate).not.toHaveBeenCalled()
  })
})
