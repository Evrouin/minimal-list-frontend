import { App } from '@capacitor/app'

/**
 * BR-15: biometric gate on app resume (cold launch is handled in middleware/auth.global.ts).
 * Native only; does nothing on web or when biometrics are off.
 */
export default defineNuxtPlugin(() => {
  if (!isNativeApp()) return

  const authStore = useAuthStore()
  const router = useRouter()

  const onResume = async () => {
    if (!authStore.needsBiometricUnlock()) return
    const unlocked = await authStore.unlockWithBiometricsIfNeeded()
    if (unlocked) return
    // Failure or cancel: fall back to the login page (which offers biometrics again or a password).
    if (!router.currentRoute.value.path.startsWith('/auth/')) navigateTo('/auth/login')
  }

  try {
    App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) onResume().catch(() => {})
    }).catch(() => {})
  } catch {
    // App plugin unavailable: no resume gate
  }
})
