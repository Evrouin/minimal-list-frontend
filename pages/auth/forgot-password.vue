<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

const authStore = useAuthStore()

const email = ref('')
const sentTo = ref('')
const errorMsg = ref('')
const loading = ref(false)

const send = (address: string) => authStore.requestPasswordReset({ email: address })

const handleSubmit = async () => {
  errorMsg.value = ''
  loading.value = true
  try {
    await send(email.value)
    sentTo.value = email.value
  } catch (e: unknown) {
    const msg = (e as { message?: string })?.message?.toLowerCase() || ''
    errorMsg.value = msg.includes('too many') ? 'too many requests. wait a few minutes and try again.' : "couldn't send the link. try again."
  } finally {
    loading.value = false
  }
}

const SUBTITLE = "we'll email you a link to set a new one."
</script>

<template>
  <AuthFormCard :title="sentTo ? 'check your inbox' : 'reset password'" :subtitle="sentTo ? undefined : SUBTITLE">
    <AuthInboxNotice
      v-if="sentTo"
      :email="sentTo"
      message="no email after a few minutes? check spam, or try the address you signed up with."
      :resend="() => send(sentTo)"
      @back="sentTo = ''"
    />

    <form v-else @submit.prevent="handleSubmit">
      <AppInput
        v-model="email"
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

      <div v-if="errorMsg" class="mt-4">
        <AuthBanner>{{ errorMsg }}</AuthBanner>
      </div>

      <AppButton type="submit" class="mt-5" variant="primary" size="lg" block :loading="loading" loading-text="sending…">
        send reset link
      </AppButton>
    </form>

    <template v-if="!sentTo" #below>
      remembered it?
      <NuxtLink to="/auth/login" class="rounded-sm text-ink underline-offset-2 hover:underline focus-ring">log in</NuxtLink>
    </template>
  </AuthFormCard>
</template>
