<script setup lang="ts">
import { useTodoStore } from '~/stores/todos'
import { useFolders } from '~/composables/useFolders'
import type { Folder } from '~/types/folder'

const todoStore = useTodoStore()
const folderStore = useFolderStore()
const { unarchiveFolder } = useFolders()

todoStore.setFilterType('archived')

onMounted(async () => {
  // In parallel (FE-15); both reuse data fetched in the last 30 s.
  await Promise.all([todoStore.fetchArchived(), folderStore.fetchArchivedFolders({ maxAge: 30_000 })])
})

onUnmounted(() => {
  // Only the on-screen list is cleared; the view cache keeps archive for the next visit.
  todoStore.clearTodos()
  expandedFolder.value = null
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
  <div class="flex min-h-screen w-full flex-col items-center pt-10">
    <div class="w-full max-w-lg px-4 min-[1920px]:max-w-400 sm:max-w-none md:max-w-3xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-7xl">
      <template v-if="expandedFolder">
        <PageHeader class="mx-2.5" :title="expandedFolder.name" menu>
          <template #prepend>
            <AppButton variant="ghost" icon aria-label="back to archive" title="back to archive" @click="toggleFolder(expandedFolder)">
              <Icon name="uil:arrow-left" class="text-xl" />
            </AppButton>
          </template>
          <AppButton variant="ghost" size="sm" @click="handleUnarchiveFolder(expandedFolder.uuid)">
            <Icon name="uil:folder-upload" class="text-sm" aria-hidden="true" />
            unarchive folder
          </AppButton>
        </PageHeader>
        <TodoList />
      </template>

      <!-- Default archive view -->
      <template v-else>
        <PageHeader class="mx-2.5" title="archive" />

        <section v-if="folderStore.archivedFolders.length" class="mx-2.5 mb-6" aria-labelledby="archived-folders-label">
          <h2 id="archived-folders-label" class="mb-3 text-meta text-ink-subtle lowercase">folders</h2>
          <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <li
              v-for="folder in folderStore.archivedFolders"
              :key="folder.uuid"
              class="group relative flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 transition-shadow duration-fast has-focus-visible:ring-2 has-focus-visible:ring-accent hover:shadow-md hover:ring-1 hover:ring-ink/15"
            >
              <Icon name="uil:folder" class="shrink-0 text-lg text-ink-subtle" aria-hidden="true" />
              <button
                type="button"
                class="min-w-0 flex-1 cursor-pointer text-left outline-none after:absolute after:inset-0 after:content-['']"
                :aria-label="`open ${folder.name}`"
                @click="toggleFolder(folder)"
              >
                <span class="block truncate text-title font-bold text-ink">{{ folder.name }}</span>
                <span class="block text-meta text-ink-subtle lowercase">{{ folder.note_count }} note{{ folder.note_count === 1 ? '' : 's' }}</span>
              </button>
              <AppButton variant="ghost" size="sm" class="relative z-1" @click="handleUnarchiveFolder(folder.uuid)">unarchive</AppButton>
            </li>
          </ul>
        </section>

        <TodoList />
        <div v-if="todoStore.loadingMore" class="flex justify-center py-4">
          <AppSpinner class="text-ink-faint" />
        </div>
      </template>
    </div>
  </div>
</template>
