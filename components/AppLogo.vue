<!--
  AppLogo: the "typing" mark (two ragged text lines, a short line and a caret), inlined so it follows
  currentColor. Geometry (36x34 units) is shared with public/favicon.svg and the Android/PWA icons:
  line 28, line 36, short line 12, caret 4x14 next to the short line. The ragged first line keeps it
  from reading as a descending "sort" icon; keep the caret at every size.

  Props
    variant?: 'mark' | 'wordmark'   default 'mark'. wordmark = mark + live "minimal list" text (bold).
    size?: number                   mark height in px, default 24. Wordmark text scales with it.
    label?: string                  accessible name. Omit when visible text next to it already names it
                                    (decorative → aria-hidden). The wordmark's text is always readable.
  Color: inherits currentColor (text-ink, text-brand, …). Full opacity; don't fade it.
-->
<template>
  <span
    class="inline-flex shrink-0 items-center"
    :style="variant === 'wordmark' ? { gap: `${Math.round(size * 0.45)}px` } : undefined"
    :role="label ? 'img' : undefined"
    :aria-label="label"
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 36 34"
      fill="currentColor"
      :width="Math.round((size * 36) / 34)"
      :height="size"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="0" y="0" width="28" height="6" rx="3" />
      <rect x="0" y="12" width="36" height="6" rx="3" />
      <rect x="0" y="24" width="12" height="6" rx="3" />
      <rect x="17" y="20" width="4" height="14" rx="2" />
    </svg>
    <span
      v-if="variant === 'wordmark'"
      class="leading-none font-bold whitespace-nowrap lowercase"
      :style="{ fontSize: `${Math.round(size * 0.8)}px` }"
      :aria-hidden="label ? 'true' : undefined"
      >minimal list</span
    >
  </span>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'mark' | 'wordmark'
    size?: number
    label?: string
  }>(),
  { variant: 'mark', size: 24, label: undefined },
)
</script>
