<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

const authStore = useAuthStore()
const { signIn: googleSignIn } = useGoogleAuth()

const form = reactive({
  email: '',
  password: '',
})
const errorMsg = ref('')
const showPassword = ref(false)
const showResend = ref(false)
const resendCooldown = ref(false)
const resendMsg = ref('')
const showResendReactivation = ref(false)
const reactivationCooldown = ref(false)

const api = useAuthApi()

// BR-15: offered when biometrics are on, the refresh token is still valid, and the device can prompt
const biometricReady = ref(false)
const biometricBusy = ref(false)
onMounted(async () => {
  if (!authStore.canUseBiometrics) return
  biometricReady.value = await isBiometryAvailable()
})

const handleBiometricLogin = async () => {
  if (biometricBusy.value) return
  errorMsg.value = ''
  biometricBusy.value = true
  try {
    const result = await authStore.loginWithBiometrics()
    if (result === 'success') return navigateTo('/')
    if (result === 'session-expired') {
      biometricReady.value = false
      errorMsg.value = 'session expired. sign in with your password.'
    } else if (result === 'unavailable') {
      biometricReady.value = false
      errorMsg.value = 'biometrics unavailable. sign in with your password.'
    } else if (result === 'failed') errorMsg.value = 'biometric sign-in failed. use your password.'
  } finally {
    biometricBusy.value = false
  }
}

/** Shared by email and Google login. Returns true when the message was an account-state error. */
const showAccountStateError = (msg: string) => {
  if (msg.includes('locked')) errorMsg.value = 'account locked. check your email to unlock.'
  else if (msg.includes('scheduled for deletion')) errorMsg.value = 'account scheduled for deletion. check your email to cancel.'
  else if (msg.includes('deactivated') && msg.includes('reactivation')) {
    errorMsg.value = 'account deactivated. check your email for a reactivation link.'
    showResendReactivation.value = true
  } else if (msg.includes('deactivated')) errorMsg.value = 'account deactivated. please contact support.'
  else return false
  return true
}

const handleLogin = async () => {
  errorMsg.value = ''
  showResend.value = false
  showResendReactivation.value = false
  resendMsg.value = ''
  try {
    await authStore.login(form)
    navigateTo('/')
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message?.toLowerCase() || ''
    if (showAccountStateError(msg)) return
    if (msg.includes('verify')) {
      errorMsg.value = 'please verify your email first.'
      showResend.value = true
    } else errorMsg.value = 'invalid email or password'
  }
}

const resendVerification = async () => {
  if (resendCooldown.value || !form.email) return
  try {
    await api.resendVerification(form.email)
    resendMsg.value = 'verification email sent — check your inbox.'
    resendCooldown.value = true
    setTimeout(() => {
      resendCooldown.value = false
    }, 60000)
  } catch {
    resendMsg.value = 'failed to send. try again later.'
  }
}

const resendReactivation = async () => {
  if (reactivationCooldown.value) return
  if (!form.email) {
    resendMsg.value = 'enter your email above, then tap resend.'
    return
  }
  try {
    const res = await api.resendReactivation(form.email)
    resendMsg.value = res?.message?.toLowerCase() || 'if the account can be reactivated, a new link has been sent.'
    reactivationCooldown.value = true
    setTimeout(() => {
      reactivationCooldown.value = false
    }, 60000)
  } catch {
    resendMsg.value = 'failed to send. try again later.'
  }
}

const handleGoogleLogin = async () => {
  errorMsg.value = ''
  showResend.value = false
  showResendReactivation.value = false
  resendMsg.value = ''
  try {
    const accessToken = await googleSignIn()
    await authStore.googleLogin(accessToken)
    navigateTo('/')
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message?.toLowerCase() || ''
    // Check account state first: the pending-deletion message contains "cancel".
    if (showAccountStateError(msg)) return
    if (msg.includes('popup') || msg.includes('closed') || msg.includes('cancel')) return
    errorMsg.value = 'google login failed'
  }
}
</script>

<template>
  <AuthFormCard title="login" link-to="/auth/register" link-label="create an account?">
    <form @submit.prevent="handleLogin">
      <div class="space-y-5">
        <div>
          <label for="login-email" class="mb-1 block text-xs text-ink-subtle">email</label>
          <input
            id="login-email"
            v-model="form.email"
            type="email"
            placeholder="user@example.com"
            class="w-full rounded-lg bg-gray-600 px-3 py-4 text-xs text-white placeholder-ink-faint focus:outline-none md:py-2.5"
          >
        </div>
        <div>
          <label for="login-password" class="mb-1 block text-xs text-ink-subtle">password</label>
          <div class="relative">
            <input
              id="login-password"
              v-model="form.password"
              :type="showPassword ? 'text' : 'password'"
              placeholder="password"
              class="w-full rounded-lg bg-gray-600 px-3 py-4 pr-9 text-xs text-white placeholder-ink-faint focus:outline-none md:py-2.5"
            >
            <button
              type="button"
              class="absolute top-1/2 right-2 -translate-y-1/2 text-ink-subtle hover:text-ink-muted"
              tabindex="-1"
              @click="showPassword = !showPassword"
            >
              <Icon
                :name="showPassword ? 'uil:eye-slash' : 'uil:eye'"
                class="mt-2 text-base text-ink-subtle hover:text-ink-muted md:text-sm"
              />
            </button>
          </div>
        </div>
      </div>

      <div v-if="errorMsg" class="mt-4 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">
        {{ errorMsg }}
        <button
          v-if="showResend"
          type="button"
          :disabled="resendCooldown"
          class="ml-1 cursor-pointer py-4 underline hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-50 md:py-2.5"
          @click="resendVerification"
        >
          {{ resendCooldown ? 'sent' : 'resend' }}
        </button>
        <button
          v-if="showResendReactivation"
          type="button"
          :disabled="reactivationCooldown"
          class="ml-1 cursor-pointer py-4 underline hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-50 md:py-2.5"
          @click="resendReactivation"
        >
          {{ reactivationCooldown ? 'sent' : 'resend reactivation link' }}
        </button>
      </div>
      <div v-if="resendMsg" class="mt-2 rounded-lg bg-green-500/10 px-3 py-2 text-xs text-green-300">{{ resendMsg }}</div>

      <button
        type="submit"
        :disabled="authStore.loading"
        class="mt-5 w-full cursor-pointer rounded-lg bg-gray-600 px-4 py-4 text-xs text-white lowercase transition-colors hover:bg-gray-500 disabled:opacity-50 md:py-2.5"
      >
        <Icon v-if="authStore.loading" name="uil:spinner-alt" class="animate-spin" />
        <span v-else>login</span>
      </button>

      <button
        v-if="biometricReady"
        type="button"
        :disabled="biometricBusy"
        class="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-gray-600 px-4 py-4 text-xs text-white lowercase transition-colors hover:bg-gray-500 disabled:opacity-50 md:py-2.5"
        @click="handleBiometricLogin"
      >
        <Icon name="mdi:fingerprint" />
        sign in with biometrics
      </button>

      <div class="my-4 flex items-center gap-3">
        <div class="h-px flex-1 bg-white/10" />
        <span class="text-xs text-ink-subtle lowercase">or</span>
        <div class="h-px flex-1 bg-white/10" />
      </div>

      <button
        type="button"
        class="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-gray-600 px-4 py-4 text-xs text-white lowercase transition-colors hover:bg-gray-500 md:py-2.5"
        @click="handleGoogleLogin"
      >
        <Icon name="logos:google-icon" />
        sign in with google
      </button>
    </form>

    <div class="mt-4 flex justify-center">
      <NuxtLink to="/auth/forgot-password" class="text-xs text-ink-subtle lowercase hover:text-ink-muted">forgot password?</NuxtLink>
    </div>
  </AuthFormCard>
</template>
