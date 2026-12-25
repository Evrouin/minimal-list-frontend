import { describe, it, expect } from 'vitest'
import type { Todo } from '~/types'
import { firstLine, groupReminders } from '~/utils/reminderGroups'

const now = new Date(2026, 2, 10, 12, 0).getTime() // tue 10 mar 12:00
const at = (days: number, h: number) => new Date(2026, 2, 10 + days, h, 0).toISOString()
const note = (uuid: string, extra: Partial<Todo>): Todo => ({
  uuid,
  folder: null,
  title: uuid,
  body: '',
  color: 'default',
  completed: false,
  deleted: false,
  pinned: false,
  editing: false,
  is_archived: false,
  archived_by_folder: false,
  ...extra,
})

describe('groupReminders', () => {
  it('orders by fire time and buckets by day', () => {
    const groups = groupReminders(
      [
        note('later', { reminder_at: at(20, 9) }),
        note('tomorrow', { reminder_at: at(1, 9) }),
        note('overdue', { reminder_at: at(0, 9) }),
        note('today', { reminder_at: at(0, 18) }),
        note('week', { reminder_at: at(3, 9) }),
        note('none', { reminder_at: null }),
      ],
      now,
    )
    expect(groups.map((g) => [g.key, g.rows.map((r) => r.todo.uuid)])).toEqual([
      ['overdue', ['overdue']],
      ['today', ['today']],
      ['tomorrow', ['tomorrow']],
      ['this week', ['week']],
      ['later', ['later']],
    ])
  })

  it('uses a future snooze as the time and never marks it overdue', () => {
    const [g] = groupReminders([note('s', { reminder_at: at(0, 9), snoozed_until: at(0, 15) })], now)
    expect(g!.key).toBe('today')
    expect(g!.rows[0]!.snoozed).toBe(true)
    expect(g!.rows[0]!.overdue).toBe(false)
  })
})

describe('firstLine', () => {
  it('returns the first non-empty text line', () => {
    expect(firstLine('<p></p><p>Book the &amp; Ryokan</p><p>second</p>')).toBe('Book the & Ryokan')
    expect(firstLine('<ul><li><p>milk</p></li><li><p>eggs</p></li></ul>')).toBe('milk')
    expect(firstLine('')).toBe('')
  })
})
