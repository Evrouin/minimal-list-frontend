import { Capacitor } from '@capacitor/core'

const BIOMETRIC_KEY = 'biometricEnabled'

export type BiometricResult = 'success' | 'cancelled' | 'failed' | 'unavailable'

export const isNativeApp = (): boolean => {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

/** Device-local opt-in. Always false on web so web behavior is unchanged. */
export const isBiometricEnabled = (): boolean => {
  if (!isNativeApp()) return false
  try {
    return localStorage.getItem(BIOMETRIC_KEY) === 'true'
  } catch {
    return false
  }
}

export const setBiometricEnabled = (enabled: boolean) => {
  try {
    if (enabled) localStorage.setItem(BIOMETRIC_KEY, 'true')
    else localStorage.removeItem(BIOMETRIC_KEY)
  } catch {
    // storage unavailable: setting stays off
  }
}

const loadPlugin = async () => {
  if (!isNativeApp()) return null
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
    return BiometricAuth
  } catch {
    return null
  }
}

/** True when the device has biometry the app can use and the user has enrolled. */
export const isBiometryAvailable = async (): Promise<boolean> => {
  const plugin = await loadPlugin()
  if (!plugin) return false
  try {
    const result = await plugin.checkBiometry()
    return !!result?.isAvailable
  } catch {
    return false
  }
}

const CANCEL_CODES = new Set(['userCancel', 'appCancel', 'systemCancel', 'userFallback'])

let promptPromise: Promise<BiometricResult> | null = null

/** Shows the OS biometric prompt. Concurrent callers share one prompt. Never throws. */
export const promptBiometric = (reason = 'unlock minimal list'): Promise<BiometricResult> => {
  if (promptPromise) return promptPromise
  promptPromise = (async (): Promise<BiometricResult> => {
    const plugin = await loadPlugin()
    if (!plugin) return 'unavailable'
    try {
      const check = await plugin.checkBiometry()
      if (!check?.isAvailable) return 'unavailable'
      await plugin.authenticate({
        reason,
        cancelTitle: 'use password',
        allowDeviceCredential: false,
        androidTitle: 'minimal list',
        androidSubtitle: reason,
        androidConfirmationRequired: false,
      })
      return 'success'
    } catch (e: unknown) {
      const code = (e as { code?: string })?.code || ''
      return CANCEL_CODES.has(code) ? 'cancelled' : 'failed'
    }
  })().finally(() => {
    promptPromise = null
  })
  return promptPromise
}
