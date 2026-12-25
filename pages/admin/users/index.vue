<script setup lang="ts">
import type { User } from '~/types/auth'
import { formatDate, formatIso } from '~/utils/formatDate'

definePageMeta({ middleware: ['admin'], layout: 'admin' })

const api = useAdminApi()
const users = ref<User[]>([])
const loading = ref(true)
const error = ref('')
const search = ref('')
const searching = ref(false)
let searchTimer: ReturnType<typeof setTimeout>

const page = ref(1)
const totalCount = ref(0)
const pageSize = 15
const totalPages = computed(() => Math.ceil(totalCount.value / pageSize))

type SortKey = 'email' | 'username' | 'is_active' | 'is_verified' | 'role' | 'created_at'
const sortKey = ref<SortKey>('created_at')
const sortAsc = ref(false)

const fetchUsers = async () => {
  try {
    const res = await api.getUsers(page.value, search.value || undefined)
    users.value = res.results
    totalCount.value = res.count
    error.value = ''
  } catch {
    error.value = 'failed to load users'
  }
}

onMounted(async () => {
  await fetchUsers()
  loading.value = false
})

const onSearch = () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(async () => {
    searching.value = true
    page.value = 1
    await fetchUsers()
    searching.value = false
  }, 400)
}

const goToPage = async (p: number) => {
  if (p < 1 || p > totalPages.value || p === page.value) return
  page.value = p
  searching.value = true
  await fetchUsers()
  searching.value = false
}

const toggleSort = (key: SortKey) => {
  if (sortKey.value === key) sortAsc.value = !sortAsc.value
  else {
    sortKey.value = key
    sortAsc.value = true
  }
}

const sortedUsers = computed(() => {
  const k = sortKey.value
  const dir = sortAsc.value ? 1 : -1
  return [...users.value].sort((a, b) => {
    const av = a[k]
    const bv = b[k]
    if (typeof av === 'boolean' || typeof bv === 'boolean') return ((av ? 1 : 0) - (bv ? 1 : 0)) * dir
    return String(av ?? '').localeCompare(String(bv ?? '')) * dir
  })
})

const columns: { key: SortKey; label: string; center?: boolean }[] = [
  { key: 'email', label: 'email' },
  { key: 'username', label: 'username' },
  { key: 'is_active', label: 'active', center: true },
  { key: 'is_verified', label: 'verified', center: true },
  { key: 'role', label: 'admin', center: true },
  { key: 'created_at', label: 'joined' },
]
const ariaSort = (key: SortKey) => (sortKey.value === key ? (sortAsc.value ? 'ascending' : 'descending') : 'none')
const userLink = (u: User) => `/admin/users/${u.uuid}`
</script>

<template>
  <div class="flex flex-1 flex-col">
    <PageHeader title="users">
      <AppButton variant="primary" size="sm" to="/admin/users/create">
        <Icon name="uil:plus" aria-hidden="true" /> create user
      </AppButton>
    </PageHeader>

    <AppInput
      v-model="search"
      type="search"
      class="mb-4 sm:max-w-xs"
      placeholder="search email or username…"
      aria-label="search users"
      autocomplete="off"
      @input="onSearch"
    />

    <AppSpinner v-if="loading" class="py-6 text-ink-subtle" />
    <p v-else-if="error" class="py-4 text-body text-danger-ink" role="alert">{{ error }}</p>

    <div v-else class="flex flex-1 flex-col justify-between transition-opacity" :class="searching ? 'opacity-50' : ''" :aria-busy="searching">
      <div>
        <!-- mobile: list -->
        <ul class="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface md:hidden">
          <li v-for="u in sortedUsers" :key="u.uuid">
            <NuxtLink :to="userLink(u)" class="block px-4 py-3 transition-colors hover:bg-ink/5 focus-ring-inset">
              <div class="flex items-center justify-between gap-3">
                <p class="min-w-0 truncate text-body text-ink">{{ u.email }}</p>
                <PillBadge v-if="u.role === 1" color="yellow" label="admin" />
              </div>
              <p class="mt-0.5 flex flex-wrap gap-x-3 text-meta text-ink-subtle">
                <span>{{ u.username || '—' }}</span>
                <span v-if="!u.is_active" class="text-danger-ink">deactivated</span>
                <span v-if="!u.is_verified">unverified</span>
                <span v-if="u.scheduled_deletion_at" class="text-warning">deletion {{ formatDate(u.scheduled_deletion_at) }}</span>
                <span class="ml-auto">{{ formatDate(u.created_at) }}</span>
              </p>
            </NuxtLink>
          </li>
          <li v-if="users.length === 0" class="p-4 text-center text-body text-ink-subtle">no users</li>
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
                  :class="[col.center ? 'w-20 text-center' : '', col.key === 'email' ? 'w-[34%]' : '', col.key === 'created_at' ? 'w-28' : '']"
                >
                  <button type="button" class="inline-flex cursor-pointer items-center gap-1 rounded-sm lowercase hover:text-ink focus-ring" @click="toggleSort(col.key)">
                    {{ col.label }}
                    <Icon
                      v-if="sortKey === col.key"
                      :name="sortAsc ? 'uil:arrow-up' : 'uil:arrow-down'"
                      class="text-sm text-ink"
                      aria-hidden="true"
                    />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-line">
              <tr
                v-for="u in sortedUsers"
                :key="u.uuid"
                class="relative cursor-pointer transition-colors hover:bg-ink/5 has-focus-visible:bg-ink/5"
                @click="navigateTo(userLink(u))"
              >
                <td class="truncate px-4 py-2.5">
                  <NuxtLink :to="userLink(u)" class="rounded-sm focus-ring" @click.stop>{{ u.email }}</NuxtLink>
                  <span v-if="u.scheduled_deletion_at" class="ml-2 text-meta text-warning" :title="`scheduled for deletion ${formatDate(u.scheduled_deletion_at)}`">
                    pending deletion
                  </span>
                </td>
                <td class="truncate px-4 py-2.5 text-ink-muted">{{ u.username || '—' }}</td>
                <td class="px-4 py-2.5 text-center"><AdminFlag :value="u.is_active" label="active" /></td>
                <td class="px-4 py-2.5 text-center"><AdminFlag :value="u.is_verified" label="verified" /></td>
                <td class="px-4 py-2.5 text-center"><AdminFlag :value="u.role === 1" label="admin" tone="warning" /></td>
                <td class="px-4 py-2.5 text-meta text-ink-subtle">
                  <time :datetime="formatIso(u.created_at)">{{ formatDate(u.created_at) }}</time>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="users.length === 0" class="p-4 text-center text-body text-ink-subtle">no users</p>
        </div>
      </div>

      <AdminPagination :page="page" :total-pages="totalPages" :total-count="totalCount" label="users" @update:page="goToPage" />
    </div>
  </div>
</template>
