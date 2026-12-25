import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const setViewport = (desktop: boolean) => {
  window.matchMedia = vi.fn(() => ({ matches: desktop, addEventListener: vi.fn() })) as unknown as typeof window.matchMedia
}

const loadStore = async () => {
  vi.resetModules()
  const { useUiStore, SIDEBAR_COLLAPSED_KEY } = await import('~/stores/ui')
  setActivePinia(createPinia())
  return { ui: useUiStore(), KEY: SIDEBAR_COLLAPSED_KEY }
}

describe('ui store: sidebar', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
    vi.clearAllTimers()
  })

  it('on desktop, open/toggle collapse the persistent sidebar and persist the state', async () => {
    setViewport(true)
    const { ui, KEY } = await loadStore()
    expect(ui.isDesktop).toBe(true)
    expect(ui.sidebarPinned).toBe(true)
    ui.toggleSidebar()
    expect(ui.sidebarCollapsed).toBe(true)
    expect(ui.sidebarOpen).toBe(false)
    expect(localStorage.getItem(KEY)).toBe('true')
    ui.openSidebar()
    expect(ui.sidebarCollapsed).toBe(false)
    expect(localStorage.getItem(KEY)).toBe('false')
  })

  it('restores the collapsed state from localStorage', async () => {
    setViewport(true)
    localStorage.setItem('sidebar_collapsed', 'true')
    const { ui } = await loadStore()
    expect(ui.sidebarCollapsed).toBe(true)
    expect(ui.sidebarPinned).toBe(false)
  })

  it('below lg, open/toggle drive the drawer', async () => {
    setViewport(false)
    const { ui } = await loadStore()
    ui.openSidebar()
    expect(ui.sidebarOpen).toBe(true)
    expect(ui.sidebarCollapsed).toBe(false)
    ui.toggleSidebar()
    expect(ui.sidebarOpen).toBe(false)
  })

  it('dispatches a resize after the collapse transition so grids relayout', async () => {
    setViewport(true)
    const { ui } = await loadStore()
    const spy = vi.fn()
    window.addEventListener('resize', spy)
    ui.setCollapsed(true)
    expect(spy).not.toHaveBeenCalled()
    vi.advanceTimersByTime(400)
    expect(spy).toHaveBeenCalledTimes(1)
    window.removeEventListener('resize', spy)
  })
})
