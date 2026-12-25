<!--
  Default layout: the navigation shell for signed-in pages.
  - From lg up the sidebar is persistent (224px) and the content is offset by it; collapsing it
    (hamburger or `[`) gives the content the full width. Below lg it is a drawer.
  - Pages that are not part of the app (landing, auth, faq, maintenance) render bare.
  - Any button with aria-controls="app-sidebar" is a sidebar toggle. From lg up it hides while the
    sidebar is expanded (style block in AppSidebar.vue), so pages don't need to know the viewport.
-->
<template>
  <div class="min-h-screen bg-bg">
    <AppSidebar v-if="showShell" />
    <div class="min-w-0 transition-[padding] duration-slow ease-standard" :class="showShell && ui.sidebarPinned ? 'lg:pl-56' : ''">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
const ui = useUiStore()
const showShell = useShowAppShell()
useSidebarShortcut()
</script>

