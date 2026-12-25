<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { passwordServerError, validatePassword } from '~/utils/password'

const authStore = useAuthStore()
const route = useRoute()

const token = (route.params.token as string) || ''
const password = ref('')
const errorMsg = ref('')
const tokenInvalid = ref(false)
const done = ref(false)
const loading = ref(false)
const rulesId = useId()

const handleSubmit = async () => {
  errorMsg.value = ''
  tokenInvalid.value = false

  const invalid = validatePassword(password.value)
  if (invalid) {
    errorMsg.value = invalid
    return
  }

  loading.value = true
  try {
    await authStore.confirmPasswordReset({ token, new_password: password.value, new_password2: password.value })
    done.value = true
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message?.toLowerCase() || ''
    const pw = passwordServerError(msg)
    if (pw) errorMsg.value = pw
    else {
      errorMsg.value = 'this reset link is invalid or has expired.'
      tokenInvalid.value = true
    }
  } finally {
    loading.value = false
  }
}

const SUBTITLE = "pick one you don't use anywhere else."
</script>

<template>
  <AuthFormCard :title="done ? 'password updated' : 'set a new password'" :subtitle="done ? undefined : SUBTITLE">
    <AuthStatus
      v-if="done"
      state="success"
      loading-text=""
      message="your new password is saved."
      :action="{ label: 'log in', to: '/auth/login' }"
      redirect-to="/auth/login"
    />

    <form v-else @submit.prevent="handleSubmit">
      <!-- lets password managers file the new password under the right account -->
      <input type="text" name="username" autocomplete="username" class="sr-only" tabindex="-1" aria-hidden="true" >
      <AppInput
        v-model="password"
        size="lg"
        label="new password"
        type="password"
        name="new-password"
        autocomplete="new-password"
        password-toggle
        required
        :aria-describedby="rulesId"
      />
      <PasswordRules :id="rulesId" :password="password" />

      <div v-if="errorMsg" class="mt-4">
        <AuthBanner>
          {{ errorMsg }}
          <template v-if="tokenInvalid" #action>
            <NuxtLink to="/auth/forgot-password" class="rounded-sm font-bold underline underline-offset-2 focus-ring">
              request a new link
            </NuxtLink>
          </template>
        </AuthBanner>
      </div>

      <AppButton type="submit" class="mt-5" variant="primary" size="lg" block :loading="loading" loading-text="saving…">
        save password
      </AppButton>
    </form>
  </AuthFormCard>
</template>
