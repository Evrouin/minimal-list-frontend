/**
 * Short, absolute reminder label for cards and lists.
 *
 * - under 1 hour away: relative ("in 45m", "in 1m")
 * - today: "today 15:00"
 * - tomorrow: "tomorrow 09:00"
 * - within the next 6 days: weekday + time ("tue 09:00")
 * - same year: "12 mar 09:00"
 * - other years: "12 mar 2027"
 * - past: same formats, the caller decides how to mark it overdue
 *
 * Times follow the user's locale hour cycle (12h locales get "3:00 pm").
 */
export const formatReminderTime = (iso: string, now: Date = new Date()): string => {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''

  const diffMs = at.getTime() - now.getTime()
  if (diffMs > 0 && diffMs < 60 * 60 * 1000) {
    return `in ${Math.max(1, Math.round(diffMs / 60000))}m`
  }

  const time = at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }).toLowerCase()
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const dayDiff = Math.round((startOfDay(at) - startOfDay(now)) / 86400000)

  if (dayDiff === 0) return `today ${time}`
  if (dayDiff === 1) return `tomorrow ${time}`
  if (dayDiff === -1) return `yesterday ${time}`
  if (dayDiff > 1 && dayDiff < 7) {
    return `${at.toLocaleDateString(undefined, { weekday: 'short' }).toLowerCase()} ${time}`
  }

  const day = at.getDate()
  const month = at.toLocaleDateString(undefined, { month: 'short' }).toLowerCase()
  if (at.getFullYear() === now.getFullYear()) return `${day} ${month} ${time}`
  return `${day} ${month} ${at.getFullYear()}`
}
