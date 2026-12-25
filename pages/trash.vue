<script setup lang="ts">
import { useTodoStore } from '~/stores/todos'

const todoStore = useTodoStore()
const todoListRef = ref<{ openEmptyTrash: () => void } | null>(null)

// Set filterType synchronously so the folder watcher won't clear trash todos
todoStore.setFilterType('deleted')

const hasTrash = computed(() => todoStore.todos.length > 0)

onMounted(async () => {
  await todoStore.fetchTrash()
})

onUnmounted(() => {
  todoStore.clearTodos()
})
</script>

<template>
  <div class="flex min-h-screen w-full flex-col items-center pt-10">
    <div class="w-full max-w-lg px-4 min-[1920px]:max-w-400 sm:max-w-none md:max-w-3xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-7xl">
      <PageHeader class="mx-2.5" title="trash">
        <AppButton v-if="hasTrash" variant="ghost" size="sm" class="hover:text-danger-ink" @click="todoListRef?.openEmptyTrash()">
          <Icon name="uil:trash-alt" class="text-sm" aria-hidden="true" />
          empty trash
        </AppButton>
      </PageHeader>
      <p v-if="hasTrash" class="mx-2.5 -mt-2 mb-4 text-meta text-ink-subtle lowercase">
        deleted notes stay here until you empty the trash.
      </p>
      <TodoList ref="todoListRef" />
      <div v-if="todoStore.loadingMore" class="flex justify-center py-4">
        <AppSpinner class="text-ink-faint" />
      </div>
    </div>
  </div>
</template>
