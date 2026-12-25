import type { Todo } from '~/types'

type ReminderFields = Pick<Todo, 'reminder_at' | 'snoozed_until' | 'recurrence_rule' | 'completed' | 'deleted' | 'is_archived'>

const toMs = (iso?: string | null): number | null => {
  if (!iso) return null
  const ms = new Date(iso).getTime()
  return Number.isNaN(ms) ? null : ms
}

/**
 * When the reminder should (or did last) fire, in ms.
 * - A future snooze always wins, even past the next recurrence.
 * - A past snooze that is later than reminder_at was the last fire, so it stays the fire time.
 * - Otherwise reminder_at.
 */
export const getFireTime = (todo: Pick<Todo, 'reminder_at' | 'snoozed_until'>, now: number = Date.now()): number | null => {
  const reminderAt = toMs(todo.reminder_at)
  if (reminderAt === null) return null
  const snoozedUntil = toMs(todo.snoozed_until)
  if (snoozedUntil !== null && (snoozedUntil > now || snoozedUntil > reminderAt)) return snoozedUntil
  return reminderAt
}

/** Notes that may notify: active, not completed, not archived, with a reminder. */
export const isSchedulable = (todo: ReminderFields): boolean =>
  !!toMs(todo.reminder_at) && !todo.completed && !todo.deleted && !todo.is_archived

export const isRecurring = (todo: Pick<Todo, 'recurrence_rule' | 'reminder_at'>): boolean =>
  !!todo.reminder_at && !!todo.recurrence_rule && todo.recurrence_rule !== 'none'

/**
 * A recurring reminder whose occurrence has passed and is not held by a future snooze.
 * The backend always moves reminder_at at least one step, so only call advance when this is true.
 */
export const needsAdvance = (todo: ReminderFields, now: number = Date.now()): boolean => {
  if (!isSchedulable(todo) || !isRecurring(todo)) return false
  const reminderAt = toMs(todo.reminder_at)!
  const snoozedUntil = toMs(todo.snoozed_until)
  if (snoozedUntil !== null && snoozedUntil > now) return false
  return reminderAt <= now
}

export type SnoozeOption = '15m' | '1h' | 'tomorrow'

export const SNOOZE_OPTIONS: { key: SnoozeOption; label: string }[] = [
  { key: '15m', label: '15m' },
  { key: '1h', label: '1h' },
  { key: 'tomorrow', label: 'tomorrow' },
]

/**
 * Snooze target as an ISO string. "tomorrow" is tomorrow's date at the reminder's time of day
 * (or the current time of day when there is no reminder).
 */
export const snoozeUntil = (option: SnoozeOption, now: number = Date.now(), reminderAt?: string | null): string => {
  if (option === '15m') return new Date(now + 15 * 60 * 1000).toISOString()
  if (option === '1h') return new Date(now + 60 * 60 * 1000).toISOString()
  const base = toMs(reminderAt) ?? now
  const time = new Date(base)
  const target = new Date(now)
  target.setDate(target.getDate() + 1)
  target.setHours(time.getHours(), time.getMinutes(), 0, 0)
  return target.toISOString()
}

/** Native full reminder sync (FE-11): at most every 6 h, or forced after a change that moves many reminders. */
export const REMINDER_SYNC_KEY = 'reminders-synced-at'
export const REMINDER_SYNC_TTL_MS = 6 * 60 * 60 * 1000

const lastReminderSync = (): number => {
  if (typeof localStorage === 'undefined') return 0
  const value = Number(localStorage.getItem(REMINDER_SYNC_KEY))
  return Number.isFinite(value) ? value : 0
}

export const reminderSyncDue = (now: number = Date.now()): boolean => now - lastReminderSync() >= REMINDER_SYNC_TTL_MS

export const markRemindersSynced = (now: number = Date.now()) => {
  if (typeof localStorage !== 'undefined') localStorage.setItem(REMINDER_SYNC_KEY, String(now))
}

export const clearReminderSync = () => {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(REMINDER_SYNC_KEY)
}
