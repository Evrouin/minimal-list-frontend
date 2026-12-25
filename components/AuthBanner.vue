<!--
  AuthBanner: one message inside an auth card.
  Props
    tone?: 'danger' | 'success'   default 'danger'. danger = role="alert", success = role="status".
  Slots
    default   the message (one line, lowercase copy)
    action    optional single action (a button or link), rendered after the message
-->
<template>
  <div
    :role="tone === 'success' ? 'status' : 'alert'"
    class="flex items-start gap-2 rounded-md px-3 py-2.5 text-body"
    :class="tone === 'success' ? 'bg-success/10 text-ink' : 'bg-danger/10 text-danger-ink'"
  >
    <Icon
      :name="tone === 'success' ? 'uil:check-circle' : 'uil:exclamation-circle'"
      class="mt-0.5 shrink-0 text-base"
      :class="tone === 'success' ? 'text-success' : ''"
      aria-hidden="true"
    />
    <p class="min-w-0 flex-1">
      <slot />
      <template v-if="$slots.action">
        {{ ' ' }}
        <slot name="action" />
      </template>
    </p>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ tone?: 'danger' | 'success' }>(), { tone: 'danger' })
</script>
