<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { passwordServerError, validatePassword } from '~/utils/password'

const authStore = useAuthStore()
const { signIn: googleSignIn } = useGoogleAuth()
const api = useAuthApi()

const form = reactive({
  email: '',
  password: '',
})
const errorMsg = ref('')
const emailTaken = ref(false)
const sentTo = ref('')
const rulesId = useId()

const handleRegister = async () => {
  errorMsg.value = ''
  emailTaken.value = false

  const invalid = validatePassword(form.password)
  if (invalid) {
    errorMsg.value = invalid
    return
  }

  try {
    // One password field with a show toggle replaces "confirm password" (F-03).
    await authStore.register({ email: form.email, password: form.password, password2: form.password })
    sentTo.value = form.email
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message?.toLowerCase() || ''
    if (msg.includes('already') || msg.includes('exists')) {
      errorMsg.value = 'an account with this email already exists.'
      emailTaken.value = true
    } else if (msg.includes('too many')) errorMsg.value = 'too many attempts. wait a few minutes and try again.'
    else errorMsg.value = passwordServerError(msg) ?? "couldn't create the account. try again."
  }
}

const goBack = () => {
  sentTo.value = ''
  form.password = ''
}

const handleGoogleSignUp = async () => {
  errorMsg.value = ''
  emailTaken.value = false
  try {
    const accessToken = await googleSignIn()
    await authStore.googleLogin(accessToken)
    navigateTo('/')
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message?.toLowerCase() || ''
    if (msg.includes('popup') || msg.includes('closed') || msg.includes('cancel')) return
    if (msg.includes('deactivated')) errorMsg.value = 'this account is deactivated. contact support to restore it.'
    else errorMsg.value = "couldn't continue with google. try again."
  }
}
</script>

<template>
  <AuthFormCard :title="sentTo ? 'check your inbox' : 'create account'" :subtitle="sentTo ? undefined : 'free. no ads. your notes stay yours.'">
    <AuthInboxNotice
      v-if="sentTo"
      :email="sentTo"
      message="open it to verify your account, then log in."
      :resend="() => api.resendVerification(sentTo)"
      @back="goBack"
    />

    <form v-else @submit.prevent="handleRegister">
      <AppInput
        v-model="form.email"
        size="lg"
        label="email"
        type="email"
        name="email"
        autocomplete="email"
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
        name="new-password"
        autocomplete="new-password"
        password-toggle
        required
        :aria-describedby="rulesId"
      />
      <PasswordRules :id="rulesId" :password="form.password" />

      <div v-if="errorMsg" class="mt-4">
        <AuthBanner>
          {{ errorMsg }}
          <template v-if="emailTaken" #action>
            <NuxtLink to="/auth/login" class="rounded-sm font-bold underline underline-offset-2 focus-ring">log in</NuxtLink>
          </template>
        </AuthBanner>
      </div>

      <AppButton type="submit" class="mt-5" variant="primary" size="lg" block :loading="authStore.loading" loading-text="creating account…">
        create account
      </AppButton>

      <div class="my-5 flex items-center gap-3" aria-hidden="true">
        <div class="h-px flex-1 bg-line" />
        <span class="text-meta text-ink-subtle">or</span>
        <div class="h-px flex-1 bg-line" />
      </div>

      <AppButton variant="outline" size="lg" block @click="handleGoogleSignUp">
        <Icon name="logos:google-icon" aria-hidden="true" />
        continue with google
      </AppButton>
    </form>

    <template v-if="!sentTo" #below>
      already have an account?
      <NuxtLink to="/auth/login" class="rounded-sm text-ink underline-offset-2 hover:underline focus-ring">log in</NuxtLink>
    </template>
  </AuthFormCard>
</template>
