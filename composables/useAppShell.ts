/**
 * Navigation shell helpers used by layouts/default.vue and layouts/admin.vue.
 *
 *   useShowAppShell()     computed: render the sidebar for this route (signed in, app page)
 *   useSidebarShortcut()  `[` toggles the sidebar (outside text fields) and mirrors the desktop
 *                         state on <html data-sidebar="expanded|collapsed"> for CSS
 */

/** Paths that never get the sidebar, even when signed in. */
export const isBarePath = (path: string) =>
  path === '/faq' || path === '/maintenance' || (path.startsWith('/auth/') && path !== '/auth/profile')

const isTypingTarget = (el: EventTarget | null) => {
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

/** `[` with no modifiers, outside text fields and open dialogs. */
export const isSidebarShortcut = (e: KeyboardEvent) =>
  e.key === '[' &&
  !e.ctrlKey &&
  !e.metaKey &&
  !e.altKey &&
  !e.defaultPrevented &&
  !isTypingTarget(e.target) &&
  !document.querySelector('[aria-modal="true"]:not(#app-sidebar)')

export const useShowAppShell = () => {
  const authStore = useAuthStore()
  const route = useRoute()
  return computed(() => authStore.isAuthenticated && !isBarePath(route.path))
}

export const useSidebarShortcut = () => {
  const ui = useUiStore()

  const onKeydown = (e: KeyboardEvent) => {
    if (!isSidebarShortcut(e)) return
    e.preventDefault()
    ui.toggleSidebar()
  }

  watchEffect(() => {
    if (import.meta.client) document.documentElement.dataset.sidebar = ui.sidebarCollapsed ? 'collapsed' : 'expanded'
  })

  onMounted(() => document.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
}
