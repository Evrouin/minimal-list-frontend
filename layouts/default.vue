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
    <a
      v-if="showShell"
      href="#main-content"
      class="fixed top-2 left-2 z-banner -translate-y-20 rounded-md bg-surface-raised px-3 py-2 text-body text-ink lowercase shadow-xl focus:translate-y-0 focus-ring"
      @click.prevent="focusMain"
      >skip to content</a
    >
    <AppSidebar v-if="showShell" />
    <main id="main-content" tabindex="-1" class="min-w-0 outline-none transition-[padding] duration-slow ease-standard" :class="showShell && ui.sidebarPinned ? 'lg:pl-56' : ''">
      <slot />
    </main>
  </div>
</template>

<script setup lang="ts">
const ui = useUiStore()
const showShell = useShowAppShell()
useSidebarShortcut()
const focusMain = () => document.getElementById('main-content')?.focus()
</script>

