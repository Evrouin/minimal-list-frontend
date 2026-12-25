<!--
  Admin layout: the same shell as layouts/default.vue (sidebar with admin sub-items) plus the
  admin content column.
-->
<template>
  <div class="min-h-screen bg-bg">
    <AppSidebar v-if="showShell" />
    <div class="min-w-0 transition-[padding] duration-slow ease-standard" :class="showShell && ui.sidebarPinned ? 'lg:pl-56' : ''">
      <div class="mx-auto flex min-h-screen w-full max-w-5xl flex-col px-4 pt-6 pb-6 sm:px-6 lg:pt-8">
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
const ui = useUiStore()
const showShell = useShowAppShell()
useSidebarShortcut()
</script>

