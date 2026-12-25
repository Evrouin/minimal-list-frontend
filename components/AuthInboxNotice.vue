<!--
  AuthInboxNotice: the "check your inbox" state that replaces a form after it sent an email
  (register, forgot password).
  Props
    email: string                  shown in the message
    message?: string               line under the email, e.g. "open it to verify your account."
    resend: () => Promise<unknown> called by "resend email"; 60s cooldown after each send
  Emits
    back   "wrong email? go back" (the page shows the form again)
  Focus moves to the message on mount so keyboard and screen reader users land on the new state.
-->
<template>
  <div class="text-center">
    <Icon name="uil:envelope-check" class="text-3xl text-ink-muted" aria-hidden="true" />
    <p ref="messageRef" tabindex="-1" role="status" class="mt-3 text-body text-ink outline-none">
      we sent a link to <span class="font-bold break-all">{{ email }}</span
      >.
      <span v-if="message" class="mt-1 block text-ink-subtle">{{ message }}</span>
    </p>
    <AppButton class="mt-5" block size="lg" :loading="sending" loading-text="sending…" :disabled="cooldown > 0" @click="onResend">
      {{ cooldown > 0 ? `resend in ${cooldown}s` : 'resend email' }}
    </AppButton>
    <p v-if="feedback" class="mt-2 text-meta text-ink-subtle" role="status">{{ feedback }}</p>
    <button type="button" class="mt-4 cursor-pointer rounded-sm text-body text-ink-subtle hover:text-ink focus-ring" @click="emit('back')">
      wrong email? <span class="underline underline-offset-2">go back</span>
    </button>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ email: string; message?: string; resend: () => Promise<unknown> }>()
const emit = defineEmits<{ back: [] }>()

const COOLDOWN = 60
const messageRef = ref<HTMLElement | null>(null)
const sending = ref(false)
const cooldown = ref(COOLDOWN)
const feedback = ref('')
let timer: ReturnType<typeof setInterval> | null = null

const startCooldown = () => {
  cooldown.value = COOLDOWN
  if (timer) clearInterval(timer)
  timer = setInterval(() => {
    cooldown.value -= 1
    if (cooldown.value <= 0 && timer) {
      clearInterval(timer)
      timer = null
    }
  }, 1000)
}

const onResend = async () => {
  if (sending.value || cooldown.value > 0) return
  sending.value = true
  feedback.value = ''
  try {
    await props.resend()
    feedback.value = 'sent again. check your spam folder too.'
    startCooldown()
  } catch {
    feedback.value = "couldn't send. try again in a minute."
  } finally {
    sending.value = false
  }
}

onMounted(() => {
  startCooldown()
  messageRef.value?.focus()
})
onUnmounted(() => {
  if (timer) clearInterval(timer)
})
</script>
