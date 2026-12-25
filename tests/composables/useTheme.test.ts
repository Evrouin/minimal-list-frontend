import { describe, it, expect, beforeEach, vi } from 'vitest'
import { parsePreference, resolveTheme, useTheme } from '~/composables/useTheme'

const mockMedia = (light: boolean) => {
  const listeners: ((e: { matches: boolean }) => void)[] = []
  const mql = { matches: light, addEventListener: (_: string, cb: (e: { matches: boolean }) => void) => listeners.push(cb) }
  vi.stubGlobal('matchMedia', vi.fn(() => mql))
  window.matchMedia = globalThis.matchMedia
  return {
    set(value: boolean) {
      mql.matches = value
      listeners.forEach((cb) => cb({ matches: value }))
    },
  }
}

describe('theme preference', () => {
  it('parses stored values, defaulting to dark', () => {
    expect(parsePreference('light')).toBe('light')
    expect(parsePreference('system')).toBe('system')
    expect(parsePreference(null)).toBe('dark')
    expect(parsePreference('blue')).toBe('dark')
  })

  it('resolves system from prefers-color-scheme', () => {
    expect(resolveTheme('system', true)).toBe('light')
    expect(resolveTheme('system', false)).toBe('dark')
    expect(resolveTheme('light', false)).toBe('light')
    expect(resolveTheme('dark', true)).toBe('dark')
  })
})

describe('useTheme', () => {
  beforeEach(() => {
    localStorage.clear()
    delete document.documentElement.dataset.theme
  })

  it('stores the preference and applies the resolved theme', () => {
    mockMedia(true)
    const { setPreference, theme, preference } = useTheme()
    setPreference('system')
    expect(localStorage.getItem('theme')).toBe('system')
    expect(preference.value).toBe('system')
    expect(theme.value).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    setPreference('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('follows the OS live while on system', () => {
    const media = mockMedia(false)
    localStorage.setItem('theme', 'system')
    const { init, theme } = useTheme()
    init()
    expect(theme.value).toBe('dark')
    media.set(true)
    expect(theme.value).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })
})
