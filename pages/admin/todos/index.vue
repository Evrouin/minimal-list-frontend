<script setup lang="ts">
import type { AdminTodo } from '~/composables/useAdminApi'
import { formatDate, formatIso } from '~/utils/formatDate'

definePageMeta({ middleware: ['admin'], layout: 'admin' })

const api = useAdminApi()
const todos = ref<AdminTodo[]>([])
const loading = ref(true)
const error = ref('')
const search = ref('')
const searching = ref(false)
let searchTimer: ReturnType<typeof setTimeout>

const page = ref(1)
const totalCount = ref(0)
const pageSize = 15
const totalPages = computed(() => Math.ceil(totalCount.value / pageSize))

const sortKey = ref<'title' | 'user_email' | 'status' | 'created_at'>('created_at')
const sortAsc = ref(false)

const fetchTodos = async () => {
  try {
    const res = await api.getTodos(page.value, search.value || undefined)
    todos.value = res.results
    totalCount.value = res.count
    error.value = ''
  } catch {
    error.value = 'failed to load notes'
  }
}

onMounted(async () => {
  await fetchTodos()
  loading.value = false
})

const onSearch = () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(async () => {
    searching.value = true
    page.value = 1
    await fetchTodos()
    searching.value = false
  }, 400)
}

const goToPage = async (p: number) => {
  if (p < 1 || p > totalPages.value || p === page.value) return
  page.value = p
  searching.value = true
  await fetchTodos()
  searching.value = false
}

const toggleSort = (key: typeof sortKey.value) => {
  if (sortKey.value === key) sortAsc.value = !sortAsc.value
  else {
    sortKey.value = key
    sortAsc.value = true
  }
}

const statusLabel = (t: AdminTodo) => {
  if (t.deleted) return 'deleted'
  return t.completed ? 'completed' : 'active'
}
const statusColor = (t: AdminTodo): 'green' | 'red' | 'muted' => {
  if (t.deleted) return 'red'
  return t.completed ? 'green' : 'muted'
}

const sortedTodos = computed(() => {
  const k = sortKey.value
  const dir = sortAsc.value ? 1 : -1
  return [...todos.value].sort((a, b) => {
    if (k === 'status') return statusLabel(a).localeCompare(statusLabel(b)) * dir
    return String(a[k] ?? '').localeCompare(String(b[k] ?? '')) * dir
  })
})

const columns: { key: typeof sortKey.value; label: string; width: string }[] = [
  { key: 'title', label: 'title', width: 'w-[40%]' },
  { key: 'user_email', label: 'user', width: '' },
  { key: 'status', label: 'status', width: 'w-32' },
  { key: 'created_at', label: 'created', width: 'w-28' },
]
const ariaSort = (key: typeof sortKey.value) => (sortKey.value === key ? (sortAsc.value ? 'ascending' : 'descending') : 'none')
const noteLink = (t: AdminTodo) => `/admin/todos/${t.uuid}`
</script>

<template>
  <div class="flex flex-1 flex-col">
    <PageHeader title="notes" />

    <AppInput
      v-model="search"
      type="search"
      class="mb-4 sm:max-w-xs"
      placeholder="search title or user…"
      aria-label="search notes"
      autocomplete="off"
      @input="onSearch"
    />

    <AppSpinner v-if="loading" class="py-6 text-ink-subtle" />
    <p v-else-if="error" class="py-4 text-body text-danger-ink" role="alert">{{ error }}</p>

    <div v-else class="flex flex-1 flex-col justify-between transition-opacity" :class="searching ? 'opacity-50' : ''" :aria-busy="searching">
      <div>
        <!-- mobile: list -->
        <ul class="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface md:hidden">
          <li v-for="todo in sortedTodos" :key="todo.uuid">
            <NuxtLink :to="noteLink(todo)" class="block px-4 py-3 transition-colors hover:bg-ink/5 focus-ring-inset">
              <div class="flex items-center justify-between gap-3">
                <p class="min-w-0 truncate text-body text-ink">{{ todo.title || 'untitled' }}</p>
                <PillBadge :color="statusColor(todo)" :label="statusLabel(todo)" />
              </div>
              <p class="mt-0.5 flex gap-3 text-meta text-ink-subtle">
                <span class="min-w-0 truncate">{{ todo.user_email }}</span>
                <span class="ml-auto shrink-0">{{ formatDate(todo.created_at) }}</span>
              </p>
            </NuxtLink>
          </li>
          <li v-if="todos.length === 0" class="p-4 text-center text-body text-ink-subtle">no notes</li>
        </ul>

        <!-- desktop: table -->
        <div class="hidden overflow-hidden rounded-lg border border-line bg-surface md:block">
          <table class="w-full table-fixed text-left text-body text-ink">
            <thead class="border-b border-line text-meta text-ink-subtle">
              <tr>
                <th
                  v-for="col in columns"
                  :key="col.key"
                  scope="col"
                  :aria-sort="ariaSort(col.key)"
                  class="px-4 py-2.5 font-normal"
                  :class="col.width"
                >
                  <button type="button" class="inline-flex cursor-pointer items-center gap-1 rounded-sm lowercase hover:text-ink focus-ring" @click="toggleSort(col.key)">
                    {{ col.label }}
                    <Icon v-if="sortKey === col.key" :name="sortAsc ? 'uil:arrow-up' : 'uil:arrow-down'" class="text-sm text-ink" aria-hidden="true" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              <tr
                v-for="todo in sortedTodos"
                :key="todo.uuid"
                class="cursor-pointer transition-colors hover:bg-ink/5 has-focus-visible:bg-ink/5"
                @click="navigateTo(noteLink(todo))"
              >
                <td class="truncate px-4 py-2.5">
                  <NuxtLink :to="noteLink(todo)" class="rounded-sm focus-ring" @click.stop>{{ todo.title || 'untitled' }}</NuxtLink>
                </td>
                <td class="truncate px-4 py-2.5 text-ink-muted">{{ todo.user_email }}</td>
                <td class="px-4 py-2.5"><PillBadge :color="statusColor(todo)" :label="statusLabel(todo)" /></td>
                <td class="px-4 py-2.5 text-meta text-ink-subtle">
                  <time :datetime="formatIso(todo.created_at)">{{ formatDate(todo.created_at) }}</time>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="todos.length === 0" class="p-4 text-center text-body text-ink-subtle">no notes</p>
        </div>
      </div>

      <AdminPagination :page="page" :total-pages="totalPages" :total-count="totalCount" label="notes" @update:page="goToPage" />
    </div>
  </div>
</template>
