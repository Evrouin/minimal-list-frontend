/**
 * Date formatting for tables and detail pages. Missing or unparsable input returns '—'
 * (the old backend omits user created_at, which used to render "Invalid Date").
 *
 *   formatDate('2026-03-12T10:00:00Z')          → locale date, e.g. "3/12/2026"
 *   formatDate(value, { time: true })           → locale date + time
 *   formatIso(value)                            → ISO string for title/datetime attributes, or undefined
 */
export const EMPTY_DATE = '—'

export const parseDate = (value: string | number | Date | null | undefined): Date | null => {
  if (value === null || value === undefined || value === '') return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

export const formatDate = (value: string | number | Date | null | undefined, opts: { time?: boolean } = {}) => {
  const d = parseDate(value)
  if (!d) return EMPTY_DATE
  return opts.time ? d.toLocaleString() : d.toLocaleDateString()
}

export const formatIso = (value: string | number | Date | null | undefined) => parseDate(value)?.toISOString()
