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
const searchInputRef = ref<HTMLInputElement>()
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
    todoStore.clearTodos()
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
        you're offline — changes won't sync
      </div>
    </Transition>
    <Transition name="slide">
      <div v-if="pulling || pullRefreshing" class="fixed top-0 z-banner w-full bg-gray-900 py-2 text-center text-xs text-ink-subtle lowercase">
        <span v-if="pullRefreshing">refreshing...</span>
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
          <button
            v-if="!searchOpen"
            class="cursor-pointer text-ink-subtle hover:text-white mt-2.5 ml-2.5 flex focus-ring rounded-sm focus-visible:text-white"
            aria-label="Open menu"
            aria-controls="app-sidebar"
            :aria-expanded="ui.sidebarOpen"
            @click="ui.openSidebar()"
          >
            <Icon name="uil:bars" class="text-xl" />
          </button>
          <div v-else class="ml-2.5 mt-1.5 flex flex-1 items-center gap-2">
            <Icon name="uil:search" class="text-lg text-ink-faint" />
            <input
              ref="searchInputRef"
              :value="searchQuery"
              type="text"
              class="focus-underline w-full border-b border-transparent bg-transparent text-sm text-white placeholder:text-ink-faint"
              placeholder="search notes..."
              aria-label="Search notes in all folders"
              @input="onInput(($event.target as HTMLInputElement).value)"
              @keydown.escape="exitSearch"
            >
            <button
              type="button"
              class="shrink-0 cursor-pointer text-xs whitespace-nowrap lowercase transition-colors"
              :class="includeArchived ? 'text-ink-muted hover:text-white' : 'text-ink-subtle hover:text-ink-muted'"
              :aria-pressed="includeArchived"
              title="Include archived notes"
              @click="toggleIncludeArchived(); searchInputRef?.focus()"
            >
              + archived
            </button>
            <button class="cursor-pointer text-ink-subtle hover:text-white" aria-label="Close search" @click="exitSearch">
              <Icon name="uil:times" class="text-lg" />
            </button>
          </div>
        </template>
        <div class="flex shrink-0 items-center">
          <button
            v-if="!searchOpen"
            class="cursor-pointer p-2 text-ink-subtle hover:text-white"
            title="search"
            aria-label="search"
            @click="openSearch"
          >
            <Icon name="uil:search" class="text-xl" />
          </button>
          <button
            class="hidden cursor-pointer p-2 text-ink-subtle hover:text-white sm:block"
            title="new note"
            aria-label="new note"
            @click="openCreate"
          >
            <Icon name="uil:plus" class="text-xl" />
          </button>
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
      <button
        class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-gray-900 text-ink-subtle shadow-lg transition-colors hover:bg-gray-800 hover:text-white"
        aria-label="new note"
        @click="openCreate"
      >
        <Icon name="uil:plus" class="h-5 w-5" />
      </button>
      <Transition name="fade">
        <button
          v-if="showScrollTop"
          class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-gray-900 text-ink-subtle shadow-lg transition-colors hover:bg-gray-800 hover:text-white"
          @click="scrollToTop"
        >
          <Icon name="uil:arrow-up" class="h-5 w-5" />
        </button>
      </Transition>
    </div>

    <!-- Scroll to top (desktop) -->
    <Transition name="fade">
      <div v-if="showScrollTop" class="fixed right-6 bottom-6 z-fab hidden flex-col gap-3 sm:flex">
        <button
          class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-gray-700 text-ink-subtle shadow-lg transition-colors hover:bg-gray-600 hover:text-white"
          title="new note"
          aria-label="new note"
          @click="openCreate"
        >
          <Icon name="uil:plus" class="h-5 w-5" />
        </button>
        <button
          class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-gray-700 text-ink-subtle shadow-lg transition-colors hover:bg-gray-600 hover:text-white"
          @click="scrollToTop"
        >
          <Icon name="uil:arrow-up" class="h-5 w-5" />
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
