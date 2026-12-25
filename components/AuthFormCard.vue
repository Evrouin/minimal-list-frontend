<!--
  AuthFormCard: the logged-out shell (auth forms, token pages, error, maintenance).
  One centered column (max 384px): wordmark linking to "/", <h1>, one muted line, a surface card,
  an optional line below the card and a footer with "faq".

  Props
    title: string         page heading (h1)
    subtitle?: string     one line under the heading
  Slots
    default               card content
    below                 under the card, e.g. "new here? create an account"
-->
<template>
  <div class="flex min-h-dvh w-full flex-col bg-bg">
    <main class="mx-auto flex w-full max-w-sm flex-1 flex-col px-5 pt-12 pb-10 sm:pt-[14vh]">
      <NuxtLink to="/" class="mb-8 self-start rounded-sm text-ink focus-ring">
        <AppLogo variant="wordmark" :size="22" />
      </NuxtLink>
      <h1 class="text-h1 font-bold text-ink lowercase">{{ title }}</h1>
      <p v-if="subtitle" class="mt-1 text-body text-ink-subtle">{{ subtitle }}</p>
      <div class="mt-6 rounded-lg bg-surface p-5 sm:p-6">
        <slot />
      </div>
      <div v-if="$slots.below" class="mt-6 text-center text-body text-ink-subtle">
        <slot name="below" />
      </div>
    </main>
    <footer class="pb-6 text-center text-meta">
      <NuxtLink to="/faq" class="rounded-sm text-ink-subtle hover:text-ink focus-ring">faq</NuxtLink>
    </footer>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  title: string
  subtitle?: string
}>()
</script>
