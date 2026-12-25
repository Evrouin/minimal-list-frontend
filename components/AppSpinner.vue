<!--
  AppSpinner: the one loading indicator.

  Props
    size?: 'sm' | 'md' | 'lg'   14 / 16 / 20px. Omit to inherit the current font size (text-* classes work).
    label?: string              accessible name, default 'loading'
    decorative?: boolean        hide from assistive tech (use inside a button that already says "saving…")
  Color comes from currentColor (e.g. class="text-ink-faint"). Under prefers-reduced-motion it stops spinning.
-->
<template>
  <span
    class="inline-flex shrink-0 items-center justify-center"
    :class="size ? sizes[size] : ''"
    :role="decorative ? undefined : 'status'"
    :aria-label="decorative ? undefined : (label ?? 'loading')"
    :aria-hidden="decorative ? 'true' : undefined"
  >
    <Icon name="uil:spinner-alt" class="animate-spin" />
  </span>
</template>

<script setup lang="ts">
defineProps<{
  size?: 'sm' | 'md' | 'lg'
  label?: string
  decorative?: boolean
}>()

const sizes = { sm: 'text-sm', md: 'text-base', lg: 'text-xl' } as const
</script>
