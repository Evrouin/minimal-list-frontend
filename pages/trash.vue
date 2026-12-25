<script setup lang="ts">
import { useTodoStore } from '~/stores/todos'
import { useUiStore } from '~/stores/ui'

const todoStore = useTodoStore()
const ui = useUiStore()
const todoListRef = ref<{ openEmptyTrash: () => void } | null>(null)

// Set filterType synchronously so the folder watcher won't clear trash todos
todoStore.setFilterType('deleted')

onMounted(async () => {
  await todoStore.fetchTrash()
})

onUnmounted(() => {
  todoStore.clearTodos()
})
</script>

<template>
  <div class="flex min-h-screen w-screen flex-col items-center bg-gray-800 pt-10">
    <AppSidebar />
    <div class="w-full max-w-lg px-4 min-[1920px]:max-w-400 sm:max-w-none md:max-w-3xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-7xl">
      <PageHeader class="mx-2.5" title="trash">
        <template #prepend>
          <button
            class="cursor-pointer text-ink-subtle hover:text-white mt-2.5 flex focus-ring rounded-sm focus-visible:text-white"
            aria-label="Open menu"
            aria-controls="app-sidebar"
            :aria-expanded="ui.sidebarOpen"
            @click="ui.openSidebar()"
          >
            <Icon name="uil:bars" class="text-xl" />
          </button>
        </template>
        <button class="mt-2.5 cursor-pointer text-xs text-ink-subtle lowercase hover:text-red-400" @click="todoListRef?.openEmptyTrash()">
          empty trash
        </button>
      </PageHeader>
      <TodoList ref="todoListRef" />
      <div v-if="todoStore.loadingMore" class="flex justify-center py-4">
        <Icon name="uil:spinner-alt" class="text-ink-faint inline-block animate-spin" />
      </div>
    </div>
  </div>
</template>
