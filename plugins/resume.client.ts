import { App } from '@capacitor/app'
import { handleResume } from '~/composables/useAppResume'

/**
 * Runs handleResume (proactive token refresh, revalidation) when the tab becomes visible or the
 * Android app returns to the foreground. Both events can fire for one resume; they are merged.
 */
export default defineNuxtPlugin(() => {
  const router = useRouter()
  let hiddenAt = 0
  let lastResume = 0

  const onHidden = () => {
    if (!hiddenAt) hiddenAt = Date.now()
  }
  const onVisible = () => {
    const now = Date.now()
    if (now - lastResume < 2000) return
    lastResume = now
    const hiddenFor = hiddenAt ? now - hiddenAt : 0
    hiddenAt = 0
    handleResume(hiddenFor, router.currentRoute.value.path).catch(() => {})
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') onHidden()
    else onVisible()
  })

  if (!isNativeApp()) return
  try {
    App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) onVisible()
      else onHidden()
    }).catch(() => {})
  } catch {
    // App plugin unavailable: visibilitychange still covers resume
  }
})
