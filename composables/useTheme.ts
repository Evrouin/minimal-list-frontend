/**
 * Theme: the user's preference ('dark' | 'light' | 'system') and the theme in effect ('dark' | 'light').
 *
 *   const { theme, preference, setPreference, toggle, init } = useTheme()
 *   theme        readonly ref, resolved theme (what <html data-theme> holds)
 *   preference   readonly ref, stored choice; 'system' follows prefers-color-scheme live
 *
 * Stored in localStorage 'theme'. The inline head script in nuxt.config.ts resolves it the same way
 * before the app mounts, so there is no flash.
 */
import { readonly, ref } from 'vue'

export type Theme = 'dark' | 'light'
export type ThemePreference = Theme | 'system'

export const THEME_STORAGE_KEY = 'theme'
const THEME_COLORS: Record<Theme, string> = { dark: '#1e2939', light: '#f1f3f4' }
const LIGHT_QUERY = '(prefers-color-scheme: light)'

const theme = ref<Theme>('dark')
const preference = ref<ThemePreference>('dark')
let mediaListenerBound = false

export const parsePreference = (value: string | null): ThemePreference =>
  value === 'light' || value === 'system' || value === 'dark' ? value : 'dark'

export const resolveTheme = (pref: ThemePreference, systemPrefersLight: boolean): Theme =>
  pref === 'system' ? (systemPrefersLight ? 'light' : 'dark') : pref

const systemPrefersLight = () => typeof window.matchMedia === 'function' && window.matchMedia(LIGHT_QUERY).matches

export const useTheme = () => {
  const applyResolved = () => {
    const t = resolveTheme(preference.value, systemPrefersLight())
    theme.value = t
    document.documentElement.dataset.theme = t
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[t])
  }

  const setPreference = (pref: ThemePreference) => {
    preference.value = pref
    localStorage.setItem(THEME_STORAGE_KEY, pref)
    applyResolved()
  }

  const init = () => {
    preference.value = parsePreference(localStorage.getItem(THEME_STORAGE_KEY))
    applyResolved()
    if (!mediaListenerBound && typeof window.matchMedia === 'function') {
      mediaListenerBound = true
      window.matchMedia(LIGHT_QUERY).addEventListener?.('change', () => {
        if (preference.value === 'system') applyResolved()
      })
    }
  }

  /** Flip between dark and light (leaves 'system'). */
  const toggle = () => setPreference(theme.value === 'dark' ? 'light' : 'dark')
  /** @deprecated use setPreference */
  const apply = (t: Theme) => setPreference(t)

  return { theme: readonly(theme), preference: readonly(preference), init, toggle, apply, setPreference }
}
