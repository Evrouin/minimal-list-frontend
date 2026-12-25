<script setup lang="ts">
import { useTodoStore } from '~/stores/todos'
import { useAuthStore } from '~/stores/auth'
import { useUiStore } from '~/stores/ui'
import { useFolderStore } from '~/stores/folders'

const authStore = useAuthStore()
const isLoggedIn = computed(() => authStore.isAuthenticated)

const todoStore = useTodoStore()
const folderStore = useFolderStore()
const route = useRoute()
const { online } = useOnline()
const { searchQuery, searchOpen, includeArchived, onInput, open: openSearchMode, exitSearch, toggleIncludeArchived } = useSearch()
const searchInputRef = ref<{ focus: () => void } | null>(null)
const pageTitle = computed(() => folderStore.activeFolder?.name ?? 'notes')

const openSearch = () => {
  openSearchMode()
  nextTick(() => searchInputRef.value?.focus())
}

const todoListRef = ref<{ openCreate: () => void; openNote: (uuid: string, onClose?: () => void) => void } | null>(null)

watch(
  () => route.query.folder,
  (slug) => {
    if (!authStore.isAuthenticated || !folderStore.folders.length) return
    folderStore.setActiveFolderBySlug((slug as string) ?? null)
    // A cached folder renders at once and revalidates in the background (FE-03).
    todoStore.loadTodos()
  },
)

const pendingOpen = ref<string | null>(null)

watch(
  () => route.query.open,
  (uuid) => {
    if (!uuid || !authStore.isAuthenticated) return
    pendingOpen.value = uuid as string
    navigateTo({ query: { ...route.query, open: undefined } }, { replace: true })
  },
)

watch([todoListRef, () => todoStore.loading, pendingOpen], ([ref, loading, uuid]) => {
  if (!ref || loading || !uuid) return
  // The snooze prompt hides by itself while the note dialog (a modal) is open.
  ref.openNote(uuid)
  pendingOpen.value = null
})

onMounted(async () => {
  if (authStore.isAuthenticated) {
    todoStore.filterType = 'all'
    try {
      // Joins the request app.vue already started (single-flight), so folders load once.
      if (!folderStore.folders.length) await folderStore.fetchFolders()
    } catch {
      /* non-fatal — sidebar will show fallback */
    }
    folderStore.setActiveFolderBySlug((route.query.folder as string) ?? null)
    if (route.query.open) {
      pendingOpen.value = route.query.open as string
      navigateTo({ query: { ...route.query, open: undefined } }, { replace: true })
    }
    await todoStore.loadTodos()
  }
  window.addEventListener('scroll', onScroll)
})

onUnmounted(() => {
  window.removeEventListener('scroll', onScroll)
})

const openCreate = () => todoListRef.value?.openCreate()

const showScrollTop = ref(false)
const ui = useUiStore()

const onScroll = () => {
  const top = window.scrollY
  showScrollTop.value = top > 1000
  if (!todoStore.hasMore || todoStore.loadingMore) return
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 100) {
    todoStore.loadMore()
  }
}
const scrollToTop = () => {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const headerRef = ref<HTMLElement>()
const { pulling, pullDistance, refreshing: pullRefreshing, threshold } = usePullToRefresh(headerRef, () => todoStore.refreshTodos())
</script>

<template>
  <!-- Landing page for unauthenticated users -->
  <LandingPage v-if="!isLoggedIn" />

  <!-- Notes app for authenticated users -->
  <div v-else class="flex min-h-screen w-full flex-col items-center bg-gray-800 pt-10">
    <Transition name="slide">
      <div v-if="!online" class="fixed top-0 z-banner w-full bg-gray-900 py-2 text-center text-xs text-ink-subtle lowercase">
        you're offline. changes won't sync
      </div>
    </Transition>
    <Transition name="slide">
      <div v-if="pulling || pullRefreshing" class="fixed top-0 z-banner w-full bg-gray-900 py-2 text-center text-xs text-ink-subtle lowercase">
        <span v-if="pullRefreshing">refreshing…</span>
        <span v-else-if="pullDistance >= threshold">release to refresh</span>
        <span v-else>pull to refresh</span>
      </div>
    </Transition>
    <div
      ref="headerRef"
      class="w-full max-w-lg px-4 min-[1920px]:max-w-400 sm:max-w-none md:max-w-3xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-7xl"
    >
      <PageHeader :title="searchOpen ? '' : pageTitle">
        <template #prepend>
          <AppButton
            v-if="!searchOpen"
            variant="ghost"
            icon
            class="mt-1 ml-1"
            aria-label="open menu"
            aria-controls="app-sidebar"
            :aria-expanded="ui.sidebarOpen"
            @click="ui.openSidebar()"
          >
            <Icon name="uil:bars" class="size-5" aria-hidden="true" />
          </AppButton>
          <search v-else class="ml-1 flex flex-1 items-center gap-1 sm:gap-2">
            <Icon name="uil:search" class="ml-2 size-5 shrink-0 text-ink-subtle" aria-hidden="true" />
            <AppInput
              ref="searchInputRef"
              variant="underline"
              type="text"
              class="min-w-0 flex-1 sm:w-72 sm:flex-none md:w-96"
              :model-value="searchQuery"
              placeholder="search notes…"
              aria-label="search all notes"
              autocomplete="off"
              enterkeyhint="search"
              @update:model-value="onInput"
              @keydown.escape="exitSearch"
            />
            <AppButton
              variant="ghost"
              size="sm"
              :class="includeArchived && 'bg-ink/10 text-ink'"
              :aria-pressed="includeArchived"
              @click="toggleIncludeArchived(); searchInputRef?.focus()"
            >
              <Icon :name="includeArchived ? 'uil:check-square' : 'uil:square-shape'" class="size-4" aria-hidden="true" />
              <span class="hidden sm:inline">include archived</span>
              <span class="sm:hidden">archived</span>
            </AppButton>
            <AppButton variant="ghost" icon aria-label="close search" title="close search" @click="exitSearch">
              <Icon name="uil:times" class="size-5" aria-hidden="true" />
            </AppButton>
          </search>
        </template>
        <div class="flex shrink-0 items-center gap-1">
          <AppButton v-if="!searchOpen" variant="ghost" icon aria-label="search" title="search" @click="openSearch">
            <Icon name="uil:search" class="size-5" aria-hidden="true" />
          </AppButton>
          <AppButton variant="ghost" icon class="max-sm:hidden" aria-label="new note" title="new note" @click="openCreate">
            <Icon name="uil:plus" class="size-5" aria-hidden="true" />
          </AppButton>
        </div>
      </PageHeader>
    </div>
    <div class="w-full max-w-lg px-4 pb-10 min-[1920px]:max-w-400 sm:max-w-none md:max-w-3xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-7xl">
      <TodoList ref="todoListRef" />
      <div v-if="todoStore.loadingMore" class="flex justify-center py-4">
        <AppSpinner class="text-ink-faint" />
      </div>
    </div>

    <div
      v-if="!searchOpen"
      class="fixed right-6 bottom-[calc(1.5rem+var(--toast-offset,0px))] z-fab flex flex-col gap-3 transition-[bottom] duration-base ease-standard sm:hidden"
    >
      <button class="flex size-11 cursor-pointer items-center justify-center rounded-full bg-surface-raised text-ink-muted shadow-lg ring-1 ring-line transition-colors hover:text-ink focus-ring" aria-label="new note" @click="openCreate">
        <Icon name="uil:plus" class="size-5" aria-hidden="true" />
      </button>
      <Transition name="fade">
        <button v-if="showScrollTop" class="flex size-11 cursor-pointer items-center justify-center rounded-full bg-surface-raised text-ink-muted shadow-lg ring-1 ring-line transition-colors hover:text-ink focus-ring" aria-label="back to top" @click="scrollToTop">
          <Icon name="uil:arrow-up" class="size-5" aria-hidden="true" />
        </button>
      </Transition>
    </div>

    <!-- Scroll to top (desktop) -->
    <Transition name="fade">
      <div v-if="showScrollTop" class="fixed right-6 bottom-[calc(1.5rem+var(--toast-offset,0px))] z-fab hidden flex-col gap-3 sm:flex">
        <button class="flex size-10 cursor-pointer items-center justify-center rounded-full bg-surface text-ink-muted shadow-lg ring-1 ring-line transition-colors hover:text-ink focus-ring" title="new note" aria-label="new note" @click="openCreate">
          <Icon name="uil:plus" class="size-5" aria-hidden="true" />
        </button>
        <button class="flex size-10 cursor-pointer items-center justify-center rounded-full bg-surface text-ink-muted shadow-lg ring-1 ring-line transition-colors hover:text-ink focus-ring" title="back to top" aria-label="back to top" @click="scrollToTop">
          <Icon name="uil:arrow-up" class="size-5" aria-hidden="true" />
        </button>
      </div>
    </Transition>

  </div>
</template>

<style scoped>
.scrollbar-hidden::-webkit-scrollbar {
  display: none;
}

.scrollbar-hidden {
  -ms-overflow-style: none;
  scrollbar-width: none;
  scroll-behavior: smooth;
}
</style>
