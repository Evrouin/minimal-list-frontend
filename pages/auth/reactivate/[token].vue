<script setup lang="ts">
const route = useRoute()
const api = useAuthApi()
const state = ref<'loading' | 'success' | 'error'>('loading')

onMounted(async () => {
  try {
    await api.reactivateAccount(route.params.token as string)
    state.value = 'success'
  } catch {
    state.value = 'error'
  }
})
</script>

<template>
  <AuthFormCard title="reactivate account">
    <AuthStatus
      :state="state"
      loading-text="reactivating your account…"
      :message="
        state === 'success'
          ? 'your account is active again.'
          : 'this reactivation link is invalid or has expired. log in to get a new one.'
      "
      :action="{ label: 'continue to log in', to: '/auth/login' }"
      redirect-to="/auth/login"
    />
  </AuthFormCard>
</template>
