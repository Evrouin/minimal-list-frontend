import { describe, it, expect } from 'vitest'
import { formatReminderTime } from '../../utils/reminderTime'

const now = new Date(2026, 11, 25, 10, 0) // fri 25 dec 2026, 10:00 local
const at = (d: number, h: number, m = 0, y = 2026, mo = 11) => new Date(y, mo, d, h, m).toISOString()

describe('formatReminderTime', () => {
  it('uses relative minutes under an hour', () => {
    expect(formatReminderTime(at(25, 10, 45), now)).toBe('in 45m')
    expect(formatReminderTime(at(25, 10, 1), now)).toBe('in 1m')
  })

  it('labels today, tomorrow and yesterday', () => {
    expect(formatReminderTime(at(25, 15), now)).toMatch(/^today /)
    expect(formatReminderTime(at(26, 9), now)).toMatch(/^tomorrow /)
    expect(formatReminderTime(at(24, 9), now)).toMatch(/^yesterday /)
  })

  it('uses the weekday within a week', () => {
    const label = formatReminderTime(at(29, 9), now)
    expect(label).not.toMatch(/^(today|tomorrow)/)
    expect(label).toMatch(/^[a-z]+\.? /)
  })

  it('uses day and month later this year, and the year otherwise', () => {
    const later = formatReminderTime(at(10, 9, 0, 2026, 2), now)
    expect(later).toMatch(/^10 [a-z]+\.? /)
    expect(formatReminderTime(at(3, 9, 0, 2027, 0), now)).toMatch(/2027$/)
  })

  it('returns an empty string for invalid input', () => {
    expect(formatReminderTime('nope', now)).toBe('')
  })
})
