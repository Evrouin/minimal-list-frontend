<!--
  ConfirmDialog: yes/no confirmation in a ModalOverlay (role="alertdialog").

  Props
    modelValue: boolean       v-model (open)
    title?: string            heading, default 'confirm'  (e.g. "move to trash?")
    message?: string          body text, default 'are you sure?'
    confirmText?: string      confirm button label, default 'confirm'. Name the action ("delete forever").
    cancelText?: string       default 'cancel'
    tone?: 'danger' | 'default'   confirm button style: danger tint (default) or primary
    loading?: boolean         disables both buttons, blocks Esc/backdrop close
    loadingText?: string      confirm label while loading, default `${confirmText}…`
  Emits
    update:modelValue, confirm, cancel
  Slots
    default                   extra content between message and buttons (e.g. a password field)
  Focus starts on the cancel button; Esc and backdrop click cancel.
-->
<script setup lang="ts">
const props = defineProps<{
  modelValue: boolean
  title?: string
  message?: string
  confirmText?: string
  cancelText?: string
  tone?: 'danger' | 'default'
  loading?: boolean
  loadingText?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  'confirm': []
  'cancel': []
}>()

const uid = useId()
const titleId = `${uid}-title`
const messageId = `${uid}-message`

const confirmLabel = computed(() => props.confirmText || 'confirm')
const busyLabel = computed(() => props.loadingText ?? `${confirmLabel.value}…`)

const close = () => {
  if (props.loading) return
  emit('update:modelValue', false)
  emit('cancel')
}

const confirm = () => {
  emit('confirm')
}
</script>

<template>
  <ModalOverlay
    :show="props.modelValue"
    role="alertdialog"
    :labelledby="titleId"
    :describedby="messageId"
    @close="close"
    @click.self="close"
  >
    <div class="mx-4 w-full max-w-sm rounded-lg bg-surface p-5 shadow-xl">
      <h3 :id="titleId" class="mb-2 text-base font-bold text-ink lowercase">
        {{ props.title || 'confirm' }}
      </h3>
      <p :id="messageId" class="mb-4 text-xs text-ink-muted lowercase">
        {{ props.message || 'are you sure?' }}
      </p>
      <slot />
      <div class="flex justify-end gap-2">
        <AppButton variant="ghost" size="sm" autofocus :disabled="props.loading" @click="close">
          {{ props.cancelText || 'cancel' }}
        </AppButton>
        <AppButton
          :variant="props.tone === 'default' ? 'primary' : 'danger'"
          size="sm"
          :loading="props.loading"
          :loading-text="busyLabel"
          @click="confirm"
        >
          {{ confirmLabel }}
        </AppButton>
      </div>
    </div>
  </ModalOverlay>
</template>
