/**
 * Navigation shell state.
 *   sidebarOpen       mobile drawer (below lg) is open
 *   sidebarCollapsed  desktop sidebar (lg and up) is hidden; persisted in localStorage
 *   isDesktop         viewport is lg (1024px) or wider
 * openSidebar()/toggleSidebar() do the right thing for the current viewport, so a hamburger
 * button only has to call them.
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export const SIDEBAR_COLLAPSED_KEY = 'sidebar_collapsed'
const isClient = typeof window !== 'undefined'
const DESKTOP_QUERY = '(min-width: 1024px)'
// Longest sidebar transition (duration-slow) plus a frame, before grids relayout.
const RELAYOUT_DELAY_MS = 320

export const useUiStore = defineStore('ui', () => {
  const sidebarOpen = ref(false)
  const sidebarCollapsed = ref(isClient && localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true')
  const isDesktop = ref(isClient && typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches)

  // Masonry grids size themselves on window resize; the content column changes width without one.
  const relayoutAfterTransition = () => {
    if (!isClient) return
    setTimeout(() => window.dispatchEvent(new Event('resize')), RELAYOUT_DELAY_MS)
  }

  const setCollapsed = (value: boolean) => {
    if (sidebarCollapsed.value === value) return
    sidebarCollapsed.value = value
    if (isClient) localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(value))
    relayoutAfterTransition()
  }

  const openSidebar = () => {
    if (isDesktop.value) setCollapsed(false)
    else sidebarOpen.value = true
  }
  const closeSidebar = () => {
    sidebarOpen.value = false
  }
  const toggleSidebar = () => {
    if (isDesktop.value) setCollapsed(!sidebarCollapsed.value)
    else sidebarOpen.value = !sidebarOpen.value
  }

  /** True when the desktop sidebar takes space next to the content. */
  const sidebarPinned = computed(() => isDesktop.value && !sidebarCollapsed.value)

  if (isClient && typeof window.matchMedia === 'function') {
    window.matchMedia(DESKTOP_QUERY).addEventListener?.('change', (e) => {
      isDesktop.value = e.matches
      if (e.matches) sidebarOpen.value = false
    })
  }

  return { sidebarOpen, sidebarCollapsed, isDesktop, sidebarPinned, openSidebar, closeSidebar, toggleSidebar, setCollapsed }
})
