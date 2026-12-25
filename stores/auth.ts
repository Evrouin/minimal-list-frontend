import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { useTodoStore } from './todos'
import { isJwtExpired } from '../utils/jwt'
import { clearReminderSync } from '../utils/reminders'
import { clearLinkPreviewCache } from '../composables/useLinkPreviews'
import { isBiometricEnabled, isNativeApp, promptBiometric, setBiometricEnabled } from '../utils/biometric'
import type { BiometricResult } from '../utils/biometric'
import type {
  User,
  AuthTokens,
  LoginPayload,
  RegisterPayload,
  ChangePasswordPayload,
  PasswordResetRequestPayload,
  PasswordResetConfirmPayload,
} from '../types/auth'

const TOKEN_KEY = 'auth_tokens'
/** Treat tokens this close to expiry as expired. */
const ACCESS_SKEW_SECONDS = 10
const REFRESH_SKEW_SECONDS = 30

export const useAuthStore = defineStore('auth', () => {
  const api = useAuthApi()

  const user = ref<User | null>(null)
  const tokens = ref<AuthTokens | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  /** Set while the session waits for a biometric unlock. Blocks silent refresh and hides the session. */
  const biometricLocked = ref(false)
  const biometricEnabled = ref(false)
  /** When the profile was last loaded or saved (ms). */
  let profileFetchedAt = 0

  const isAuthenticated = computed(() => !!tokens.value?.access && !biometricLocked.value)
  const isAdmin = computed(() => user.value?.role === 1)

  if (typeof window !== 'undefined') {
    const stored = localStorage.getItem(TOKEN_KEY)
    if (stored && stored !== 'undefined') {
      try {
        tokens.value = JSON.parse(stored)
      } catch {
        localStorage.removeItem(TOKEN_KEY)
      }
    }
    biometricEnabled.value = isBiometricEnabled()
  }

  const saveTokens = (newTokens: AuthTokens) => {
    tokens.value = newTokens
    biometricLocked.value = false
    localStorage.setItem(TOKEN_KEY, JSON.stringify(newTokens))
  }

  const clearAuth = () => {
    tokens.value = null
    biometricLocked.value = false
    user.value = null
    profileFetchedAt = 0
    localStorage.removeItem(TOKEN_KEY)
    const todoStore = useTodoStore()
    // Wipe every cached list and search so nothing leaks into the next session.
    todoStore.resetCaches()
    clearReminderSync()
    clearLinkPreviewCache()
    todoStore.todos = []
    todoStore.filterType = 'all'
    todoStore.initialLoad = true
    const { flushAll } = useUndoToast()
    flushAll()
  }

  const withLoading = async <T>(fn: () => Promise<T>): Promise<T> => {
    loading.value = true
    error.value = null
    try {
      return await fn()
    } catch (e: unknown) {
      error.value = (e as Error).message
      throw e
    } finally {
      loading.value = false
    }
  }

  const register = (payload: RegisterPayload) => withLoading(() => api.register(payload))

  const login = (payload: LoginPayload) =>
    withLoading(async () => {
      const res = await api.login(payload)
      saveTokens(res)
      return res
    })

  const googleLogin = (googleToken: string) =>
    withLoading(async () => {
      const res = await api.googleLogin(googleToken)
      saveTokens(res.tokens)
      await fetchProfile()
      return res
    })

  /** Uses the single refresh path in useApiFetch, which stores the rotated refresh token. */
  const refreshToken = async () => {
    if (!tokens.value?.refresh) return clearAuth()
    try {
      await useApiFetch().refreshAccessToken({ redirect: false })
    } catch {
      // useApiFetch clears auth on refresh failure (except 429)
    }
  }

  /** Biometrics enabled on this native device and a refresh token that has not expired. */
  const canUseBiometrics = computed(
    () => biometricEnabled.value && isNativeApp() && !!tokens.value?.refresh && !isJwtExpired(tokens.value.refresh, REFRESH_SKEW_SECONDS),
  )

  /** Expired access token with a usable refresh token: ask for biometrics before restoring the session. */
  const needsBiometricUnlock = () =>
    !biometricLocked.value && canUseBiometrics.value && isJwtExpired(tokens.value?.access, ACCESS_SKEW_SECONDS)

  const setBiometrics = (enabled: boolean) => {
    setBiometricEnabled(enabled)
    biometricEnabled.value = enabled && isBiometricEnabled()
    if (!biometricEnabled.value) biometricLocked.value = false
  }

  /** Prompts for biometrics, then restores the session through the normal refresh path. */
  const loginWithBiometrics = async (): Promise<BiometricResult | 'session-expired'> => {
    if (!canUseBiometrics.value) return 'session-expired'
    const result = await promptBiometric()
    if (result !== 'success') return result
    try {
      await useApiFetch().refreshAccessToken({ redirect: false, biometricVerified: true })
    } catch {
      return tokens.value?.refresh ? 'failed' : 'session-expired'
    }
    biometricLocked.value = false
    try {
      await fetchProfile()
    } catch {
      // profile loads again on the next navigation
    }
    return 'success'
  }

  let unlockPromise: Promise<boolean> | null = null

  /**
   * App launch/resume gate. Returns true when the session is usable (no unlock needed or unlock succeeded).
   * On failure or cancel the session stays locked; the login page offers biometrics again or a password.
   */
  const unlockWithBiometricsIfNeeded = (): Promise<boolean> => {
    if (unlockPromise) return unlockPromise
    if (!needsBiometricUnlock()) return Promise.resolve(!biometricLocked.value)
    biometricLocked.value = true
    unlockPromise = loginWithBiometrics()
      .then((result) => result === 'success')
      .catch(() => false)
      .finally(() => {
        unlockPromise = null
      })
    return unlockPromise
  }

  /**
   * Loads the profile. request() already refreshes the token on a 401 and retries once, so other
   * errors (429, 5xx, network) just reject and keep the profile already loaded (FE-09).
   * `maxAge` (ms) skips the request when the loaded profile is newer than that (FE-15).
   */
  const fetchProfile = async (options: { maxAge?: number } = {}) => {
    if (options.maxAge && user.value && Date.now() - profileFetchedAt < options.maxAge) return
    user.value = await api.fetchProfile()
    profileFetchedAt = Date.now()
  }

  const updateProfile = async (data: Partial<User> | FormData) => {
    user.value = await api.updateProfile(data)
    profileFetchedAt = Date.now()
    return user.value
  }

  const changePassword = async (payload: ChangePasswordPayload) => {
    const response = await api.changePassword(payload)
    if (response.tokens) {
      tokens.value = response.tokens
      localStorage.setItem(TOKEN_KEY, JSON.stringify(response.tokens))
    }
  }

  const setPassword = async (payload: { new_password: string; confirm_password: string; current_password?: string }) => {
    const response = await api.setPassword(payload)
    if (response.tokens) {
      tokens.value = response.tokens
      localStorage.setItem(TOKEN_KEY, JSON.stringify(response.tokens))
    }
    if (user.value) user.value.has_password = true
    return response
  }

  const verifyEmail = (token: string) => api.verifyEmail(token)

  const requestPasswordReset = (payload: PasswordResetRequestPayload) => api.requestPasswordReset(payload)

  const confirmPasswordReset = (payload: PasswordResetConfirmPayload) => api.confirmPasswordReset(payload)

  const deleteAccount = async (password?: string) => {
    await api.deleteAccount(password)
    clearAuth()
  }

  const logout = () => {
    const refresh = tokens.value?.refresh
    clearAuth()
    useFolderStore().reset()
    if (refresh) api.logout(refresh).catch(() => {})
  }

  return {
    user,
    tokens,
    loading,
    error,
    isAuthenticated,
    isAdmin,
    clearAuth,
    saveTokens,
    biometricLocked,
    biometricEnabled,
    canUseBiometrics,
    needsBiometricUnlock,
    setBiometrics,
    loginWithBiometrics,
    unlockWithBiometricsIfNeeded,
    register,
    login,
    googleLogin,
    refreshToken,
    fetchProfile,
    updateProfile,
    changePassword,
    setPassword,
    verifyEmail,
    requestPasswordReset,
    confirmPasswordReset,
    deleteAccount,
    logout,
  }
})
