<script setup lang="ts">
defineProps<{
  title: string
  linkTo: string
  linkLabel: string
}>()
</script>

<template>
  <div class="flex min-h-screen w-screen flex-col bg-gray-800">
    <div class="flex flex-1 items-center justify-center px-4 pt-10 pb-16">
      <div class="flex w-full max-w-md items-center justify-center sm:max-w-3xl sm:gap-12">
        <!-- Logo (hidden on mobile) -->
        <div class="hidden flex-col items-center justify-center sm:flex sm:flex-1">
          <AppLogo :size="160" class="text-brand" />
          <p class="mt-4 text-center text-white">
            <span class="text-base font-bold">notes, simplified.</span>
            <br >
            <span class="text-xs text-ink-subtle">write, record, remember.</span>
          </p>
        </div>
        <!-- Form -->
        <div class="w-full max-w-md">
          <div class="mb-4 grid grid-cols-2 items-center px-1">
            <NuxtLink to="/" class="flex items-center gap-2">
              <AppLogo :size="22" class="sm:hidden" />
              <span class="text-lg font-bold text-white lowercase hover:text-ink-muted">minimal list</span>
            </NuxtLink>
            <NuxtLink :to="linkTo" class="text-right text-xs text-ink-subtle lowercase hover:text-ink-muted">{{ linkLabel }}</NuxtLink>
          </div>
          <div class="rounded-lg bg-gray-700 p-7">
            <slot />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
