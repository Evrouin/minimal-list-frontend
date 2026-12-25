import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }))
const notifications = vi.hoisted(() => ({
  requestPermissions: vi.fn(),
  getPending: vi.fn(async () => ({ notifications: [] })),
  cancel: vi.fn(),
  schedule: vi.fn(),
}))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: notifications }))

const api = { fetchReminders: vi.fn(), fetchTodos: vi.fn(), fetchTodo: vi.fn() }
vi.stubGlobal('useTodoApi', () => api)

const { useReminders } = await import('~/composables/useReminders')
const { REMINDER_SYNC_KEY, REMINDER_SYNC_TTL_MS } = await import('~/utils/reminders')
const { noteRateLimited, resetRateLimit } = await import('~/composables/useRateLimit')

const future = () => new Date(Date.now() + 3600_000).toISOString()

describe('native reminder sync (FE-11)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    resetRateLimit()
  })

  it('uses the reminders endpoint once and schedules from its light fields', async () => {
    api.fetchReminders.mockResolvedValue({
      data: [{ uuid: 'n1', title: 'pay rent', excerpt: 'before noon', reminder_at: future(), recurrence_rule: 'none', folder: 'f1' }],
      count: 1,
    })
    expect(await useReminders().syncFromServer()).toBe(true)
    expect(api.fetchReminders).toHaveBeenCalledTimes(1)
    expect(api.fetchTodos).not.toHaveBeenCalled()
    const scheduled = notifications.schedule.mock.calls[0]![0].notifications
    expect(scheduled).toHaveLength(1)
    expect(scheduled[0]).toMatchObject({ title: 'pay rent', body: 'before noon', extra: { uuid: 'n1' } })
    expect(Number(localStorage.getItem(REMINDER_SYNC_KEY))).toBeGreaterThan(0)
  })

  it('falls back to the paged list when the endpoint is missing (404)', async () => {
    api.fetchReminders.mockRejectedValue(Object.assign(new Error('not found'), { statusCode: 404 }))
    api.fetchTodos
      .mockResolvedValueOnce({ data: [{ uuid: 'a', title: 'a', body: '', reminder_at: future() }], next: 'http://api.test/api/notes/?cursor=2&has_reminder=true' })
      .mockResolvedValueOnce({ data: [{ uuid: 'b', title: 'b', body: '', reminder_at: future() }], next: null })
    await useReminders().syncFromServer()
    expect(api.fetchTodos).toHaveBeenNthCalledWith(1, 'has_reminder=true')
    expect(api.fetchTodos).toHaveBeenNthCalledWith(2, undefined, '/api/notes/?cursor=2&has_reminder=true')
    expect(notifications.schedule.mock.calls[0]![0].notifications).toHaveLength(2)
  })

  it('runs at most every 6 h unless forced', async () => {
    api.fetchReminders.mockResolvedValue({ data: [] })
    const { syncFromServer } = useReminders()
    await syncFromServer()
    expect(await syncFromServer()).toBe(false)
    expect(api.fetchReminders).toHaveBeenCalledTimes(1)

    expect(await syncFromServer(undefined, { force: true })).toBe(true)
    expect(api.fetchReminders).toHaveBeenCalledTimes(2)

    localStorage.setItem(REMINDER_SYNC_KEY, String(Date.now() - REMINDER_SYNC_TTL_MS - 1))
    expect(await syncFromServer()).toBe(true)
    expect(api.fetchReminders).toHaveBeenCalledTimes(3)
  })

  it('does not sync while rate limited', async () => {
    noteRateLimited(30)
    expect(await useReminders().syncFromServer(undefined, { force: true })).toBe(false)
    expect(api.fetchReminders).not.toHaveBeenCalled()
  })

  it('a failed sync is retried on the next call', async () => {
    api.fetchReminders.mockRejectedValueOnce(Object.assign(new Error('boom'), { statusCode: 500 })).mockResolvedValueOnce({ data: [] })
    const { syncFromServer } = useReminders()
    await expect(syncFromServer()).rejects.toBeTruthy()
    expect(await syncFromServer()).toBe(true)
  })
})
