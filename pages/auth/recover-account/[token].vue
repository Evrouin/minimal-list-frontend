<script setup lang="ts">
const route = useRoute()
const api = useAuthApi()
const state = ref<'loading' | 'success' | 'error'>('loading')

onMounted(async () => {
  try {
    await api.recoverAccount(route.params.token as string)
    state.value = 'success'
  } catch {
    state.value = 'error'
  }
})
</script>

<template>
  <AuthFormCard title="cancel account deletion">
    <AuthStatus
      :state="state"
      loading-text="restoring your account…"
      :message="state === 'success' ? 'deletion cancelled. your account and notes are safe.' : 'this link is invalid or has expired.'"
      :action="{ label: 'continue to log in', to: '/auth/login' }"
      redirect-to="/auth/login"
    />
  </AuthFormCard>
</template>
