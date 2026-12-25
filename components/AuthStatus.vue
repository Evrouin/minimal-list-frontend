<!--
  AuthStatus: result of a one-shot token link (verify email, unlock, reactivate, recover account).
  Use inside AuthFormCard.
  Props
    state: 'loading' | 'success' | 'error'
    loadingText: string                  e.g. "verifying your email…"
    message?: string                     one line for success / error
    action?: { label: string; to: string }   primary button (success and error)
    redirectTo?: string                  on success, navigate here after redirectDelay (shows a line)
    redirectDelay?: number               ms, default 2000
-->
<template>
  <div class="flex flex-col items-center text-center" aria-live="polite">
    <template v-if="state === 'loading'">
      <AppSpinner size="lg" class="text-ink-subtle" :label="loadingText" />
      <p class="mt-3 text-body text-ink-subtle">{{ loadingText }}</p>
    </template>
    <template v-else>
      <Icon
        :name="state === 'success' ? 'uil:check-circle' : 'uil:exclamation-triangle'"
        class="text-3xl"
        :class="state === 'success' ? 'text-success' : 'text-danger'"
        aria-hidden="true"
      />
      <p class="mt-3 text-body text-ink" :role="state === 'error' ? 'alert' : 'status'">{{ message }}</p>
      <p v-if="state === 'success' && redirectTo" class="mt-1 text-meta text-ink-subtle">taking you there in a moment…</p>
      <AppButton v-if="action" :to="action.to" variant="primary" size="lg" block class="mt-5">{{ action.label }}</AppButton>
    </template>
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    state: 'loading' | 'success' | 'error'
    loadingText: string
    message?: string
    action?: { label: string; to: string }
    redirectTo?: string
    redirectDelay?: number
  }>(),
  { message: '', action: undefined, redirectTo: undefined, redirectDelay: 2000 },
)

let timer: ReturnType<typeof setTimeout> | null = null
watch(
  () => props.state,
  (s) => {
    if (s === 'success' && props.redirectTo && !timer) {
      const to = props.redirectTo
      timer = setTimeout(() => navigateTo(to), props.redirectDelay)
    }
  },
  { immediate: true },
)
onUnmounted(() => {
  if (timer) clearTimeout(timer)
})
</script>
