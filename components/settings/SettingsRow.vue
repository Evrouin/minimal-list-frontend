<!--
  SettingsRow: label (+ optional hint) on the left, control on the right; stacks on narrow screens
  when `stack` is set. Props: label, hint?, labelId? (pass to the control's aria-labelledby), stack?
  Slots: default (control), below (full-width content under the row, e.g. an expanded form), label
-->
<template>
  <div class="px-4 py-3.5 sm:px-5">
    <div class="flex gap-x-4 gap-y-2" :class="stack ? 'flex-col sm:flex-row sm:items-center' : 'items-center'">
      <div class="min-w-0 flex-1">
        <p :id="labelId" class="text-body text-ink lowercase">
          <slot name="label">{{ label }}</slot>
        </p>
        <p v-if="hint" :id="labelId ? `${labelId}-hint` : undefined" class="mt-0.5 text-meta text-ink-subtle lowercase">{{ hint }}</p>
      </div>
      <div v-if="$slots.default" class="flex shrink-0 items-center gap-2">
        <slot />
      </div>
    </div>
    <slot name="below" />
  </div>
</template>

<script setup lang="ts">
defineProps<{ label?: string; hint?: string; labelId?: string; stack?: boolean }>()
</script>
