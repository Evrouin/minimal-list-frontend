<!--
  AdminFlag: quiet yes/no cell for admin tables. "yes" = a colored dot, "no" = an em dash.
  Props: value (boolean), label (accessible name, e.g. "active"), tone? 'success' | 'warning' (dot color)
-->
<script setup lang="ts">
defineProps<{ value: boolean; label: string; tone?: 'success' | 'warning' }>()
</script>

<template>
  <span class="inline-flex items-center justify-center" :title="`${label}: ${value ? 'yes' : 'no'}`">
    <span v-if="value" class="size-2 rounded-full" :class="tone === 'warning' ? 'bg-warning' : 'bg-success'" aria-hidden="true" />
    <span v-else class="text-ink-faint" aria-hidden="true">—</span>
    <span class="sr-only">{{ value ? 'yes' : 'no' }}</span>
  </span>
</template>
