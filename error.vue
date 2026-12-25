<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

const props = defineProps<{
  error: { statusCode?: number; message?: string; stack?: string }
}>()

const authStore = useAuthStore()
const code = computed(() => props.error.statusCode ?? 500)

const copy = computed(() => {
  switch (code.value) {
    case 404:
      return { title: 'page not found', text: "this page doesn't exist or has moved." }
    case 401:
      return { title: 'log in needed', text: 'your session ended. log in again to continue.' }
    case 403:
      return { title: 'no access', text: "your account doesn't have permission to see this page." }
    case 503:
      return { title: 'service unavailable', text: "we can't reach the server right now. try again in a minute." }
    default:
      return { title: 'something went wrong', text: 'an error on our side stopped this page. reloading usually fixes it.' }
  }
})

const heading = computed(() => `${code.value} · ${copy.value.title}`)
const secondary = computed<'login' | 'reload' | null>(() => {
  if (code.value === 401 || code.value === 403) return authStore.isAuthenticated && code.value === 403 ? null : 'login'
  if (code.value === 404) return null
  return 'reload'
})

// Raw messages can leak internals; only show them while developing.
const devDetails = import.meta.dev ? [props.error.message, props.error.stack].filter(Boolean).join('\n\n') : ''

useHead({ title: () => `${copy.value.title} · minimal list` })

const goHome = () => clearError({ redirect: '/' })
const goLogin = () => clearError({ redirect: '/auth/login' })
const reload = () => globalThis.location.reload()
</script>

<template>
  <AuthFormCard :title="heading">
    <p class="text-body text-ink-muted">{{ copy.text }}</p>
    <AppButton variant="primary" size="lg" block class="mt-5" @click="goHome">
      {{ authStore.isAuthenticated ? 'go to notes' : 'go home' }}
    </AppButton>
    <AppButton v-if="secondary === 'login'" variant="outline" size="lg" block class="mt-3" @click="goLogin">log in</AppButton>
    <AppButton v-else-if="secondary === 'reload'" variant="outline" size="lg" block class="mt-3" @click="reload">reload</AppButton>
    <details v-if="devDetails" class="mt-5 text-meta text-ink-subtle">
      <summary class="cursor-pointer rounded-sm focus-ring">details (dev only)</summary>
      <pre class="mt-2 max-h-60 overflow-auto rounded-md bg-surface-sunken p-3 whitespace-pre-wrap">{{ devDetails }}</pre>
    </details>
  </AuthFormCard>
</template>
