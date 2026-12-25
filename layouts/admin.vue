<!--
  Admin layout: the same shell as layouts/default.vue (sidebar with admin sub-items) plus the
  admin content column.
-->
<template>
  <div class="min-h-screen bg-bg">
    <a
      v-if="showShell"
      href="#main-content"
      class="fixed top-2 left-2 z-banner -translate-y-20 rounded-md bg-surface-raised px-3 py-2 text-body text-ink lowercase shadow-xl focus:translate-y-0 focus-ring"
      @click.prevent="focusMain"
      >skip to content</a
    >
    <AppSidebar v-if="showShell" />
    <main id="main-content" tabindex="-1" class="min-w-0 outline-none transition-[padding] duration-slow ease-standard" :class="showShell && ui.sidebarPinned ? 'lg:pl-56' : ''">
      <div class="mx-auto flex min-h-screen w-full max-w-5xl flex-col px-4 pt-10 pb-6 sm:px-6">
        <slot />
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
const ui = useUiStore()
const showShell = useShowAppShell()
useSidebarShortcut()
const focusMain = () => document.getElementById('main-content')?.focus()
</script>

