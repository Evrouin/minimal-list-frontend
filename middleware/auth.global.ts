const publicPaths = new Set(['/', '/faq', '/auth/login', '/auth/register', '/auth/forgot-password', '/maintenance'])

const isPublicPath = (path: string) =>
  publicPaths.has(path) ||
  path.startsWith('/auth/verify-email') ||
  path.startsWith('/auth/reset-password') ||
  path.startsWith('/auth/unlock-account') ||
  path.startsWith('/auth/reactivate') ||
  path.startsWith('/auth/recover-account')

const tryFetchProfile = async (authStore: ReturnType<typeof useAuthStore>) => {
  try {
    await authStore.fetchProfile()
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode
    if (status === 503) return navigateTo('/maintenance')
    // Never log out on a rate limit (429, or a 403 with code rate_limited): the session is fine.
    if (isRateLimitError(e)) return
    if (status === 401 || status === 403) authStore.logout()
  }
}

const checkNativeRedirect = async () => {
  try {
    const { Capacitor } = await import('@capacitor/core')
    if (Capacitor.isNativePlatform()) return navigateTo('/auth/login')
  } catch {
    // ignore: Capacitor not available in web context
  }
}

let coldStartChecked = false

export default defineNuxtRouteMiddleware(async (to) => {
  const config = useRuntimeConfig()
  if (config.public.maintenanceMode && to.path !== '/maintenance') {
    return navigateTo('/maintenance')
  }

  const authStore = useAuthStore()

  // BR-15: on cold launch with an expired session and biometrics on, prompt instead of redirecting to login.
  // On failure or cancel the session stays locked and the checks below send the user to the login page.
  if (!coldStartChecked) {
    coldStartChecked = true
    if (authStore.needsBiometricUnlock()) await authStore.unlockWithBiometricsIfNeeded()
  }

  if (authStore.isAuthenticated && !authStore.user) {
    const redirect = await tryFetchProfile(authStore)
    if (redirect) return redirect
  }

  if (!isPublicPath(to.path) && !authStore.isAuthenticated) {
    return navigateTo('/auth/login')
  }

  if (to.path === '/' && !authStore.isAuthenticated) {
    return checkNativeRedirect()
  }

  if (to.path === '/auth/login' && authStore.isAuthenticated) {
    return navigateTo('/')
  }
})
