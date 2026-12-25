import { describe, it, expect } from 'vitest'
import { formatDate, formatIso, parseDate, EMPTY_DATE } from '~/utils/formatDate'

describe('formatDate', () => {
  it('returns a dash for missing or invalid input', () => {
    expect(formatDate(undefined)).toBe(EMPTY_DATE)
    expect(formatDate(null)).toBe(EMPTY_DATE)
    expect(formatDate('')).toBe(EMPTY_DATE)
    expect(formatDate('not a date')).toBe(EMPTY_DATE)
    expect(formatIso('nope')).toBeUndefined()
  })

  it('formats valid dates', () => {
    const iso = '2026-03-12T10:00:00.000Z'
    expect(formatDate(iso)).toBe(new Date(iso).toLocaleDateString())
    expect(formatDate(iso, { time: true })).toBe(new Date(iso).toLocaleString())
    expect(formatIso(iso)).toBe(iso)
    expect(parseDate(iso)?.getTime()).toBe(Date.parse(iso))
  })
})
