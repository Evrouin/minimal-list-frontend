<!--
  SettingsSection: one block of the settings page. Heading (h2) above a surface card.
  Props: title, id? (anchor, defaults to the title), tone? 'danger' (red border)
  Slots: default (rows; use SettingsRow), actions (right of the heading)
-->
<template>
  <section :aria-labelledby="headingId" class="scroll-mt-6">
    <div class="mb-2 flex items-center justify-between gap-3 px-1">
      <h2 :id="headingId" class="text-title font-bold lowercase" :class="tone === 'danger' ? 'text-danger-ink' : 'text-ink'">{{ title }}</h2>
      <slot name="actions" />
    </div>
    <div class="divide-y divide-line rounded-lg border bg-surface" :class="tone === 'danger' ? 'border-danger/40' : 'border-line'">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
const props = defineProps<{ title: string; id?: string; tone?: 'danger' }>()
const headingId = computed(() => `settings-${(props.id ?? props.title).replace(/\s+/g, '-')}`)
</script>
