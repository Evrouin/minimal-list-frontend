import { describe, it, expect } from 'vitest'
import { getFireTime, isSchedulable, needsAdvance, snoozeUntil } from '~/utils/reminders'

const NOW = new Date('2026-03-10T12:00:00Z').getTime()
const iso = (offsetMin: number) => new Date(NOW + offsetMin * 60_000).toISOString()

const base = {
  reminder_at: null as string | null,
  snoozed_until: null as string | null,
  recurrence_rule: 'none' as const,
  completed: false,
  deleted: false,
  is_archived: false,
}

describe('getFireTime', () => {
  it('returns null without a reminder', () => {
    expect(getFireTime({ reminder_at: null, snoozed_until: iso(10) }, NOW)).toBeNull()
  })

  it('uses reminder_at when not snoozed', () => {
    expect(getFireTime({ reminder_at: iso(-5), snoozed_until: null }, NOW)).toBe(NOW - 5 * 60_000)
  })

  it('uses a future snooze', () => {
    expect(getFireTime({ reminder_at: iso(-5), snoozed_until: iso(10) }, NOW)).toBe(NOW + 10 * 60_000)
  })

  it('lets a future snooze win over an earlier next occurrence', () => {
    expect(getFireTime({ reminder_at: iso(60), snoozed_until: iso(120) }, NOW)).toBe(NOW + 120 * 60_000)
  })

  it('keeps a passed snooze that is later than reminder_at', () => {
    expect(getFireTime({ reminder_at: iso(-30), snoozed_until: iso(-15) }, NOW)).toBe(NOW - 15 * 60_000)
  })

  it('ignores a passed snooze that is earlier than reminder_at', () => {
    expect(getFireTime({ reminder_at: iso(600), snoozed_until: iso(-15) }, NOW)).toBe(NOW + 600 * 60_000)
  })

  it('ignores an invalid date', () => {
    expect(getFireTime({ reminder_at: 'nope', snoozed_until: null }, NOW)).toBeNull()
  })
})

describe('isSchedulable', () => {
  it('requires an active note with a reminder', () => {
    expect(isSchedulable({ ...base, reminder_at: iso(5) })).toBe(true)
    expect(isSchedulable({ ...base })).toBe(false)
    expect(isSchedulable({ ...base, reminder_at: iso(5), completed: true })).toBe(false)
    expect(isSchedulable({ ...base, reminder_at: iso(5), deleted: true })).toBe(false)
    expect(isSchedulable({ ...base, reminder_at: iso(5), is_archived: true })).toBe(false)
  })
})

describe('needsAdvance', () => {
  it('is false for non-recurring reminders', () => {
    expect(needsAdvance({ ...base, reminder_at: iso(-5) }, NOW)).toBe(false)
  })

  it('is true for a passed recurring reminder', () => {
    expect(needsAdvance({ ...base, reminder_at: iso(-5), recurrence_rule: 'daily' }, NOW)).toBe(true)
    expect(needsAdvance({ ...base, reminder_at: iso(0), recurrence_rule: 'daily' }, NOW)).toBe(true)
  })

  it('is false for a future recurring reminder', () => {
    expect(needsAdvance({ ...base, reminder_at: iso(5), recurrence_rule: 'weekly' }, NOW)).toBe(false)
  })

  it('is false while snoozed into the future', () => {
    expect(needsAdvance({ ...base, reminder_at: iso(-5), snoozed_until: iso(10), recurrence_rule: 'daily' }, NOW)).toBe(false)
  })

  it('is true once the snooze has passed', () => {
    expect(needsAdvance({ ...base, reminder_at: iso(-30), snoozed_until: iso(-1), recurrence_rule: 'monthly' }, NOW)).toBe(true)
  })

  it('is false for completed or archived notes', () => {
    expect(needsAdvance({ ...base, reminder_at: iso(-5), recurrence_rule: 'daily', completed: true }, NOW)).toBe(false)
    expect(needsAdvance({ ...base, reminder_at: iso(-5), recurrence_rule: 'daily', is_archived: true }, NOW)).toBe(false)
  })
})

describe('snoozeUntil', () => {
  it('adds 15 minutes', () => {
    expect(snoozeUntil('15m', NOW)).toBe(iso(15))
  })

  it('adds 1 hour', () => {
    expect(snoozeUntil('1h', NOW)).toBe(iso(60))
  })

  it('picks tomorrow at the reminder time of day', () => {
    const reminder = new Date(NOW)
    reminder.setDate(reminder.getDate() - 3)
    reminder.setHours(9, 30, 0, 0)
    const result = new Date(snoozeUntil('tomorrow', NOW, reminder.toISOString()))
    const expected = new Date(NOW)
    expected.setDate(expected.getDate() + 1)
    expected.setHours(9, 30, 0, 0)
    expect(result.getTime()).toBe(expected.getTime())
    expect(result.getTime()).toBeGreaterThan(NOW)
  })

  it('picks tomorrow at the current time without a reminder', () => {
    const result = new Date(snoozeUntil('tomorrow', NOW, null))
    const expected = new Date(NOW)
    expected.setDate(expected.getDate() + 1)
    expected.setSeconds(0, 0)
    expect(result.getTime()).toBe(expected.getTime())
  })
})
