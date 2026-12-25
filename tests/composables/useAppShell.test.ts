import { describe, it, expect, vi } from 'vitest'

vi.stubGlobal('useAuthStore', () => ({}))
vi.stubGlobal('useRoute', () => ({}))
vi.stubGlobal('useUiStore', () => ({}))

const { isBarePath, isSidebarShortcut } = await import('~/composables/useAppShell')

const key = (init: KeyboardEventInit & { target?: EventTarget }) => {
  const e = new KeyboardEvent('keydown', { key: '[', ...init })
  if (init.target) Object.defineProperty(e, 'target', { value: init.target })
  return e
}

describe('isBarePath', () => {
  it('keeps auth, faq and maintenance out of the shell', () => {
    expect(isBarePath('/auth/login')).toBe(true)
    expect(isBarePath('/auth/reset-password/abc')).toBe(true)
    expect(isBarePath('/faq')).toBe(true)
    expect(isBarePath('/maintenance')).toBe(true)
  })
  it('puts app pages in the shell', () => {
    for (const p of ['/', '/trash', '/archive', '/settings', '/admin/users', '/auth/profile']) expect(isBarePath(p)).toBe(false)
  })
})

describe('isSidebarShortcut', () => {
  it('accepts a bare [ outside text fields', () => {
    expect(isSidebarShortcut(key({ target: document.body }))).toBe(true)
  })
  it('ignores modifiers, other keys and typing targets', () => {
    expect(isSidebarShortcut(key({ metaKey: true, target: document.body }))).toBe(false)
    expect(isSidebarShortcut(key({ key: ']', target: document.body }))).toBe(false)
    expect(isSidebarShortcut(key({ target: document.createElement('input') }))).toBe(false)
    expect(isSidebarShortcut(key({ target: document.createElement('textarea') }))).toBe(false)
  })
  it('ignores the key while a dialog is open', () => {
    const dlg = document.createElement('div')
    dlg.setAttribute('aria-modal', 'true')
    document.body.appendChild(dlg)
    expect(isSidebarShortcut(key({ target: document.body }))).toBe(false)
    dlg.remove()
  })
})
