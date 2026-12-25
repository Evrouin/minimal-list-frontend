<script setup lang="ts">
definePageMeta({ layout: false })
useHead({ title: 'under maintenance · minimal list' })

const config = useRuntimeConfig()
const baseUrl = (config.public.authApiBase as string).replace('/api/auth', '')

const POLL_MS = 30000
const checking = ref(false)
const lastChecked = ref<number | null>(null)
const now = ref(Date.now())

const check = async () => {
  if (checking.value) return
  checking.value = true
  try {
    await $fetch(`${baseUrl}/health/`, { retry: 0 })
    // maintenanceMode forces this page; only leave when the build flag is off
    if (!config.public.maintenanceMode) return navigateTo('/')
  } catch {
    /* server still down */
  } finally {
    checking.value = false
    lastChecked.value = Date.now()
    now.value = Date.now()
  }
}

const checkedLabel = computed(() => {
  if (checking.value) return 'checking…'
  if (lastChecked.value === null) return ''
  const s = Math.max(0, Math.round((now.value - lastChecked.value) / 1000))
  return s < 5 ? 'checked just now' : `last checked ${s}s ago`
})

let poll: ReturnType<typeof setInterval> | undefined
let tick: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  check()
  poll = setInterval(check, POLL_MS)
  tick = setInterval(() => (now.value = Date.now()), 1000)
})
onUnmounted(() => {
  clearInterval(poll)
  clearInterval(tick)
})
</script>

<template>
  <AuthFormCard title="under maintenance">
    <div class="flex flex-col items-center text-center">
      <Icon name="uil:wrench" class="text-3xl text-ink-muted" aria-hidden="true" />
      <p class="mt-3 text-body text-ink">we're working on the servers. your notes are safe.</p>
      <p class="mt-1 text-body text-ink-subtle">this page checks every 30 seconds and opens the app when we're back.</p>
      <AppButton variant="primary" size="lg" block class="mt-5" :loading="checking" loading-text="checking…" @click="check">
        check now
      </AppButton>
      <p class="mt-2 min-h-4 text-meta text-ink-subtle" aria-live="polite">{{ checkedLabel }}</p>
    </div>
  </AuthFormCard>
</template>
