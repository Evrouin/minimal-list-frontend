<script setup lang="ts">
definePageMeta({ middleware: ['admin'], layout: 'admin' })

const api = useAdminApi()
const stats = ref<Awaited<ReturnType<typeof api.getStats>> | null>(null)
const error = ref('')

onMounted(async () => {
  try {
    stats.value = await api.getStats()
  } catch {
    error.value = 'failed to load stats'
  }
})

const userStats = computed(() => [
  { label: 'total users', value: stats.value?.users.total },
  { label: 'verified', value: stats.value?.users.verified },
  { label: 'joined today', value: stats.value?.users.joined_today },
])
const noteStats = computed(() => [
  { label: 'total notes', value: stats.value?.notes.total },
  { label: 'active', value: stats.value?.notes.active },
  { label: 'completed', value: stats.value?.notes.completed },
  { label: 'deleted', value: stats.value?.notes.deleted },
])
const links = [
  { to: '/admin/users', label: 'users', icon: 'uil:users-alt' },
  { to: '/admin/todos', label: 'notes', icon: 'uil:notes' },
]
</script>

<template>
  <div>
    <PageHeader title="admin" />

    <p v-if="error" class="py-4 text-body text-danger-ink" role="alert">{{ error }}</p>

    <div v-else class="space-y-8">
      <section aria-labelledby="admin-users-heading">
        <h2 id="admin-users-heading" class="mb-2 px-1 text-title font-bold text-ink lowercase">users</h2>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div v-for="stat in userStats" :key="stat.label" class="rounded-lg border border-line bg-surface p-4">
            <p class="text-h1 font-bold text-ink tabular-nums">
              <span v-if="stats">{{ stat.value }}</span>
              <span v-else class="inline-block h-7 w-12 animate-pulse rounded-sm bg-ink/10" aria-hidden="true" />
            </p>
            <p class="text-meta text-ink-subtle lowercase">{{ stat.label }}</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="admin-notes-heading">
        <h2 id="admin-notes-heading" class="mb-2 px-1 text-title font-bold text-ink lowercase">notes</h2>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div v-for="stat in noteStats" :key="stat.label" class="rounded-lg border border-line bg-surface p-4">
            <p class="text-h1 font-bold text-ink tabular-nums">
              <span v-if="stats">{{ stat.value }}</span>
              <span v-else class="inline-block h-7 w-12 animate-pulse rounded-sm bg-ink/10" aria-hidden="true" />
            </p>
            <p class="text-meta text-ink-subtle lowercase">{{ stat.label }}</p>
          </div>
        </div>
      </section>

      <nav class="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="admin sections">
        <NuxtLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          class="flex items-center justify-between rounded-lg border border-line bg-surface px-4 py-3 text-body text-ink lowercase transition-shadow hover:shadow-md hover:ring-1 hover:ring-ink/15 focus-ring"
        >
          <span class="flex items-center gap-2.5"><Icon :name="link.icon" class="text-base text-ink-subtle" aria-hidden="true" />{{ link.label }}</span>
          <Icon name="uil:angle-right" class="text-ink-subtle" aria-hidden="true" />
        </NuxtLink>
      </nav>
    </div>
  </div>
</template>
