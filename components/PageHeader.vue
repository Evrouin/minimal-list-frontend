<!--
  PageHeader: page title row with the sidebar toggle.

  Props
    title: string
    menu?: boolean   show the hamburger (opens the drawer below lg, expands the collapsed sidebar
                     from lg up; hidden from lg up while the sidebar is expanded). Default: true
                     unless a `prepend` slot is given (pages with their own leading control).
  Slots
    prepend   before the title (back arrow, search field)
    default   right-aligned actions
-->
<template>
  <div class="flex min-h-18 items-center justify-between gap-3 py-4">
    <div class="flex min-w-0 items-center gap-2">
      <AppButton
        v-if="showMenu"
        variant="ghost"
        icon
        class="-ml-2"
        aria-label="open menu"
        title="menu ( [ )"
        aria-controls="app-sidebar"
        :aria-expanded="ui.isDesktop ? !ui.sidebarCollapsed : ui.sidebarOpen"
        @click="ui.openSidebar()"
      >
        <Icon name="uil:bars" class="text-xl" />
      </AppButton>
      <slot name="prepend" />
      <h1 v-if="title" class="truncate text-h1 font-bold text-ink lowercase">{{ title }}</h1>
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{ title: string; menu?: boolean }>(), { menu: undefined })
const slots = useSlots()
const ui = useUiStore()
const showMenu = computed(() => props.menu ?? !slots.prepend)
</script>
