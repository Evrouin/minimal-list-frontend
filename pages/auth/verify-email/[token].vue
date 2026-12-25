<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

const authStore = useAuthStore()
const route = useRoute()

const state = ref<'loading' | 'success' | 'error'>('loading')

onMounted(async () => {
  try {
    await authStore.verifyEmail(route.params.token as string)
    state.value = 'success'
  } catch {
    state.value = 'error'
  }
})

const action = computed(() =>
  authStore.isAuthenticated ? { label: 'open minimal list', to: '/' } : { label: 'continue to log in', to: '/auth/login' },
)
</script>

<template>
  <AuthFormCard title="verify email">
    <AuthStatus
      :state="state"
      loading-text="verifying your email…"
      :message="state === 'success' ? 'your email is verified.' : 'this verification link is invalid or has expired. log in to get a new one.'"
      :action="action"
    />
  </AuthFormCard>
</template>
