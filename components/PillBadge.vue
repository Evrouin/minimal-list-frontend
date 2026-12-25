<!--
  PillBadge: small status label. Colors come from semantic tokens, so both themes pass AA.
  Props: color 'green' | 'red' | 'yellow' | 'orange' | 'blue' | 'muted', label
-->
<script setup lang="ts">
defineProps<{
  color: 'green' | 'red' | 'yellow' | 'blue' | 'muted' | 'orange'
  label: string
}>()

const colors = {
  green: 'bg-success/15 text-success',
  red: 'bg-danger/15 text-danger-ink',
  yellow: 'bg-warning/15 text-warning',
  orange: 'bg-warning/15 text-warning',
  blue: 'bg-accent/15 text-accent-ink',
  muted: 'bg-ink/10 text-ink-subtle',
}
</script>

<template>
  <span class="inline-flex items-center rounded-full px-2 py-0.5 text-meta whitespace-nowrap lowercase" :class="colors[color]">{{ label }}</span>
</template>
