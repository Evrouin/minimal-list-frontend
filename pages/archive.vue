<script setup lang="ts">
import { useTodoStore } from '~/stores/todos'
import { useUiStore } from '~/stores/ui'
import { useFolders } from '~/composables/useFolders'
import type { Folder } from '~/types/folder'

const todoStore = useTodoStore()
const ui = useUiStore()
const folderStore = useFolderStore()
const { unarchiveFolder } = useFolders()

todoStore.setFilterType('archived')

onMounted(async () => {
  await todoStore.fetchArchived()
  await folderStore.fetchArchivedFolders()
})

onUnmounted(() => {
  todoStore.clearTodos()
  expandedFolder.value = null
  folderStore.archivedFolders = []
})

const handleUnarchiveFolder = async (uuid: string) => {
  await unarchiveFolder(uuid)
  if (expandedFolder.value?.uuid === uuid) expandedFolder.value = null
}

// --- Folder expand ---
const expandedFolder = ref<Folder | null>(null)

const toggleFolder = async (folder: Folder) => {
  if (expandedFolder.value?.uuid === folder.uuid) {
    expandedFolder.value = null
    await todoStore.fetchArchived()
    return
  }
  expandedFolder.value = folder
  await todoStore.fetchArchivedFolder(folder.uuid)
}
</script>

<template>
  <div class="flex min-h-screen w-screen flex-col items-center bg-gray-800 pt-10">
    <AppSidebar />
    <div class="w-full max-w-lg px-4 min-[1920px]:max-w-400 sm:max-w-none md:max-w-3xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-7xl">
      <template v-if="expandedFolder">
        <PageHeader class="mx-2.5" :title="expandedFolder.name">
          <template #prepend>
            <button class="cursor-pointer text-ink-subtle hover:text-white" @click="toggleFolder(expandedFolder)">
              <Icon name="uil:arrow-left" class="mt-2.5 text-xl" />
            </button>
          </template>
        </PageHeader>
        <TodoList />
      </template>

      <!-- Default archive view -->
      <template v-else>
        <PageHeader class="mx-2.5" title="archive">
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
        </PageHeader>

        <div v-if="folderStore.archivedFolders.length" class="mx-2.5 mt-4 mb-2">
          <p class="mb-3 text-xs text-ink-subtle lowercase">folders</p>
          <div class="mb-6 columns-1 gap-3 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5">
            <div
              v-for="folder in folderStore.archivedFolders"
              :key="folder.uuid"
              class="mb-3 flex border cursor-pointer break-inside-avoid items-center justify-between rounded-lg border-line bg-gray-700 px-5 py-4 shadow-md"
              @click="toggleFolder(folder)"
            >
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-bold text-ink-muted lowercase">{{ folder.name }}</p>
                <p class="text-xs text-ink-subtle lowercase">{{ folder.note_count }} notes</p>
              </div>
              <button
                class="ml-3 shrink-0 cursor-pointer text-xs text-ink-subtle lowercase hover:text-white"
                @click.stop="handleUnarchiveFolder(folder.uuid)"
              >
                unarchive
              </button>
            </div>
          </div>
        </div>

        <TodoList />
        <div v-if="todoStore.loadingMore" class="flex justify-center py-4">
          <Icon name="uil:spinner-alt" class="text-ink-faint inline-block animate-spin" />
        </div>
      </template>
    </div>
  </div>
</template>
