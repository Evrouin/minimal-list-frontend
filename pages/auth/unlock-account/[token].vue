<script setup lang="ts">
const route = useRoute()
const api = useAuthApi()
const state = ref<'loading' | 'success' | 'error'>('loading')

onMounted(async () => {
  try {
    await api.unlockAccount(route.params.token as string)
    state.value = 'success'
  } catch {
    state.value = 'error'
  }
})
</script>

<template>
  <AuthFormCard title="unlock account">
    <AuthStatus
      :state="state"
      loading-text="unlocking your account…"
      :message="state === 'success' ? 'your account is unlocked.' : 'this unlock link is invalid or has expired.'"
      :action="{ label: 'continue to log in', to: '/auth/login' }"
      redirect-to="/auth/login"
    />
  </AuthFormCard>
</template>
