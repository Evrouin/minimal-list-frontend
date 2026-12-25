<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

const authStore = useAuthStore()
const { signIn: googleSignIn } = useGoogleAuth()
const api = useAuthApi()

const form = reactive({
  email: '',
  password: '',
})
const errorMsg = ref('')
const resendMsg = ref('')
/** The single action offered with an account-state error. */
const errorAction = ref<'verify' | 'reactivate' | null>(null)
const resendCooldown = ref(false)
const emailInput = ref<{ focus: () => void } | null>(null)

// BR-15: offered when biometrics are on, the refresh token is still valid, and the device can prompt
const biometricReady = ref(false)
const biometricBusy = ref(false)
const showPasswordForm = ref(true)
onMounted(async () => {
  if (globalThis.matchMedia?.('(pointer: fine)').matches) emailInput.value?.focus()
  if (!authStore.canUseBiometrics) return
  biometricReady.value = await isBiometryAvailable()
  if (biometricReady.value) showPasswordForm.value = false
})

const usePassword = async () => {
  showPasswordForm.value = true
  await nextTick()
  emailInput.value?.focus()
}

const resetMessages = () => {
  errorMsg.value = ''
  resendMsg.value = ''
  errorAction.value = null
}

const handleBiometricLogin = async () => {
  if (biometricBusy.value) return
  resetMessages()
  biometricBusy.value = true
  try {
    const result = await authStore.loginWithBiometrics()
    if (result === 'success') return navigateTo('/')
    if (result === 'session-expired' || result === 'unavailable') {
      biometricReady.value = false
      showPasswordForm.value = true
      errorMsg.value =
        result === 'session-expired' ? 'your session expired. log in with your password.' : 'biometrics are unavailable. log in with your password.'
    } else if (result === 'failed') errorMsg.value = "biometrics didn't match. try again or use your password."
  } finally {
    biometricBusy.value = false
  }
}

/** Shared by email and Google login. Returns true when the message was an account-state error. */
const showAccountStateError = (msg: string) => {
  if (msg.includes('locked')) errorMsg.value = 'this account is locked. check your email for the unlock link.'
  else if (msg.includes('scheduled for deletion')) errorMsg.value = 'this account is scheduled for deletion. check your email to cancel it.'
  else if (msg.includes('deactivated') && msg.includes('reactivation')) {
    errorMsg.value = 'this account is deactivated. check your email for the reactivation link.'
    errorAction.value = 'reactivate'
  } else if (msg.includes('deactivated')) errorMsg.value = 'this account is deactivated. contact support to restore it.'
  else return false
  return true
}

const handleLogin = async () => {
  resetMessages()
  try {
    await authStore.login(form)
    navigateTo('/')
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message?.toLowerCase() || ''
    if (showAccountStateError(msg)) return
    if (msg.includes('verify')) {
      errorMsg.value = 'verify your email first. we sent you a link when you signed up.'
      errorAction.value = 'verify'
    } else if (msg.includes('too many')) errorMsg.value = 'too many attempts. wait a few minutes and try again.'
    else errorMsg.value = 'wrong email or password.'
  }
}

const resend = async () => {
  if (resendCooldown.value) return
  if (!form.email) {
    resendMsg.value = 'enter your email above, then resend.'
    return
  }
  try {
    if (errorAction.value === 'verify') await api.resendVerification(form.email)
    else await api.resendReactivation(form.email)
    resendMsg.value = 'link sent. check your inbox.'
    resendCooldown.value = true
    setTimeout(() => {
      resendCooldown.value = false
    }, 60000)
  } catch {
    resendMsg.value = "couldn't send the link. try again later."
  }
}

const handleGoogleLogin = async () => {
  resetMessages()
  try {
    const accessToken = await googleSignIn()
    await authStore.googleLogin(accessToken)
    navigateTo('/')
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message?.toLowerCase() || ''
    // Check account state first: the pending-deletion message contains "cancel".
    if (showAccountStateError(msg)) return
    if (msg.includes('popup') || msg.includes('closed') || msg.includes('cancel')) return
    errorMsg.value = "couldn't log in with google. try again."
  }
}
</script>

<template>
  <AuthFormCard title="log in" subtitle="welcome back.">
    <template v-if="biometricReady">
      <AppButton variant="primary" size="lg" block :loading="biometricBusy" @click="handleBiometricLogin">
        <Icon name="uil:fingerprint" class="text-base" aria-hidden="true" />
        unlock with biometrics
      </AppButton>
      <div v-if="!showPasswordForm" class="mt-4 text-center">
        <AppButton variant="link" @click="usePassword">use password instead</AppButton>
      </div>
      <div v-if="!showPasswordForm && errorMsg" class="mt-4">
        <AuthBanner>{{ errorMsg }}</AuthBanner>
      </div>
      <div v-if="showPasswordForm" class="my-5 flex items-center gap-3" aria-hidden="true">
        <div class="h-px flex-1 bg-line" />
        <span class="text-meta text-ink-subtle">or</span>
        <div class="h-px flex-1 bg-line" />
      </div>
    </template>

    <form v-if="showPasswordForm" @submit.prevent="handleLogin">
      <AppInput
        ref="emailInput"
        v-model="form.email"
        size="lg"
        label="email"
        type="email"
        name="email"
        autocomplete="username"
        inputmode="email"
        autocapitalize="none"
        spellcheck="false"
        required
      />
      <AppInput
        v-model="form.password"
        class="mt-4"
        size="lg"
        label="password"
        type="password"
        name="password"
        autocomplete="current-password"
        password-toggle
        required
      />
      <div class="mt-2 flex justify-end">
        <NuxtLink to="/auth/forgot-password" class="rounded-sm text-meta text-ink-subtle hover:text-ink hover:underline focus-ring">
          forgot password?
        </NuxtLink>
      </div>

      <div v-if="errorMsg" class="mt-4">
        <AuthBanner>
          {{ errorMsg }}
          <template v-if="errorAction" #action>
            <button
              type="button"
              class="cursor-pointer rounded-sm font-bold underline underline-offset-2 focus-ring disabled:cursor-not-allowed disabled:opacity-60"
              :disabled="resendCooldown"
              @click="resend"
            >
              {{ resendCooldown ? 'link sent' : 'resend link' }}
            </button>
          </template>
        </AuthBanner>
        <p v-if="resendMsg" class="mt-2 text-meta text-ink-subtle" role="status">{{ resendMsg }}</p>
      </div>

      <AppButton
        type="submit"
        class="mt-5"
        :variant="biometricReady ? 'secondary' : 'primary'"
        size="lg"
        block
        :loading="authStore.loading"
        loading-text="logging in…"
      >
        log in
      </AppButton>

      <div class="my-5 flex items-center gap-3" aria-hidden="true">
        <div class="h-px flex-1 bg-line" />
        <span class="text-meta text-ink-subtle">or</span>
        <div class="h-px flex-1 bg-line" />
      </div>

      <AppButton variant="outline" size="lg" block @click="handleGoogleLogin">
        <Icon name="logos:google-icon" aria-hidden="true" />
        continue with google
      </AppButton>
    </form>

    <template #below>
      new here?
      <NuxtLink to="/auth/register" class="rounded-sm text-ink underline-offset-2 hover:underline focus-ring">create an account</NuxtLink>
    </template>
  </AuthFormCard>
</template>
