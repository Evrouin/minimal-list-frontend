import type { Todo } from '~/types'
import { getFireTime } from './reminders'

export type ReminderGroupKey = 'overdue' | 'today' | 'tomorrow' | 'this week' | 'later'
export interface ReminderRow {
  todo: Todo
  /** When it fires next (a future snooze wins), ms. */
  at: number
  overdue: boolean
  snoozed: boolean
}
export interface ReminderGroup {
  key: ReminderGroupKey
  rows: ReminderRow[]
}

const DAY = 86_400_000

/**
 * Time-ordered reminder groups for the reminders folder: overdue, today, tomorrow, this week, later.
 * Notes without a reminder (e.g. just completed) are left out. Completed notes are never overdue.
 */
export const groupReminders = (todos: readonly Todo[], now: number = Date.now()): ReminderGroup[] => {
  const d = new Date(now)
  const startOfToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const groups: Record<ReminderGroupKey, ReminderRow[]> = { 'overdue': [], 'today': [], 'tomorrow': [], 'this week': [], 'later': [] }
  const rows = todos
    .map((todo) => ({ todo, at: getFireTime(todo, now) }))
    .filter((r): r is { todo: Todo; at: number } => r.at !== null)
    .sort((a, b) => a.at - b.at)
  for (const { todo, at } of rows) {
    const snoozed = !!todo.snoozed_until && new Date(todo.snoozed_until).getTime() > now
    const overdue = at <= now && !todo.completed
    const row = { todo, at, overdue, snoozed }
    if (overdue) groups.overdue.push(row)
    else if (at < startOfToday + DAY) groups.today.push(row)
    else if (at < startOfToday + 2 * DAY) groups.tomorrow.push(row)
    else if (at < startOfToday + 7 * DAY) groups['this week'].push(row)
    else groups.later.push(row)
  }
  return (Object.keys(groups) as ReminderGroupKey[]).filter((k) => groups[k].length).map((key) => ({ key, rows: groups[key] }))
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }

/** First non-empty line of a note body (HTML), as plain text. */
export const firstLine = (html: string): string =>
  (html || '')
    .replaceAll(/<\/(p|li|div|h\d)>|<br\s*\/?>/gi, '\n')
    .replaceAll(/<[^>]*>/g, '')
    .replaceAll(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replaceAll('\u00a0', ' ')
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean) ?? ''
