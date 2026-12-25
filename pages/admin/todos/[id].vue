<script setup lang="ts">
import type { AdminTodo } from '~/composables/useAdminApi'
import { formatDate as formatDay } from '~/utils/formatDate'

definePageMeta({ middleware: ['admin'], layout: 'admin' })

const route = useRoute()
const api = useAdminApi()
const todo = ref<AdminTodo | null>(null)
const showDeleteDialog = ref(false)
const loadError = ref('')

onMounted(async () => {
  try {
    todo.value = await api.getTodo(route.params.id as string)
  } catch {
    loadError.value = 'failed to load note'
  }
})

const deleting = ref(false)

const confirmDelete = async () => {
  deleting.value = true
  try {
    await api.deleteTodo(route.params.id as string)
    navigateTo('/admin/todos')
  } catch {
    loadError.value = 'failed to delete note'
    deleting.value = false
  }
}

const formatDate = (date?: string) => formatDay(date, { time: true })

const statusLabel = (t: AdminTodo) => {
  if (t.deleted) return 'deleted'
  return t.completed ? 'completed' : 'active'
}
const statusColor = (t: AdminTodo): 'green' | 'red' | 'muted' => {
  if (t.deleted) return 'red'
  return t.completed ? 'green' : 'muted'
}
</script>

<template>
  <div>
    <PageHeader title="note" menu>
      <template #prepend>
        <AppButton variant="ghost" icon to="/admin/todos" aria-label="back to notes" title="back to notes">
          <Icon name="uil:arrow-left" class="text-xl" />
        </AppButton>
      </template>
    </PageHeader>

    <AppSpinner v-if="!todo && !loadError" class="py-6 text-ink-subtle" />
    <p v-if="loadError" class="py-4 text-body text-danger-ink" role="alert">{{ loadError }}</p>

    <div v-if="todo" class="max-w-2xl space-y-8">
      <article class="rounded-lg border border-line bg-surface p-5">
        <div class="mb-3 flex items-start justify-between gap-3">
          <h2 class="text-title font-bold text-ink">{{ todo.title || 'untitled' }}</h2>
          <PillBadge class="shrink-0" :color="statusColor(todo)" :label="statusLabel(todo)" />
        </div>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-if="todo.body" class="note-prose text-body text-ink-muted" v-html="todo.body" />
        <p v-else class="text-body text-ink-subtle italic">no content</p>
      </article>

      <SettingsSection id="admin-note-details" title="details">
        <dl class="grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-4 text-body sm:grid-cols-2 sm:px-5">
          <div>
            <dt class="text-meta text-ink-subtle">user</dt>
            <dd class="text-ink">{{ todo.user_email }}</dd>
            <dd class="text-meta text-ink-subtle">{{ todo.username }}</dd>
          </div>
          <div>
            <dt class="text-meta text-ink-subtle">pinned</dt>
            <dd class="text-ink">{{ todo.pinned ? 'yes' : '—' }}</dd>
          </div>
          <div>
            <dt class="text-meta text-ink-subtle">created</dt>
            <dd class="text-ink">{{ formatDate(todo.created_at) }}</dd>
          </div>
          <div>
            <dt class="text-meta text-ink-subtle">updated</dt>
            <dd class="text-ink">{{ formatDate(todo.updated_at) }}</dd>
          </div>
        </dl>
      </SettingsSection>

      <SettingsSection id="admin-note-danger" title="danger zone" tone="danger">
        <SettingsRow label="delete note" hint="removes the note for its owner too. this cannot be undone." stack>
          <AppButton variant="danger" size="sm" @click="showDeleteDialog = true">delete forever</AppButton>
        </SettingsRow>
      </SettingsSection>
    </div>

    <ConfirmDialog
      v-model="showDeleteDialog"
      title="delete forever?"
      message="the note is deleted for its owner too. this cannot be undone."
      confirm-text="delete forever"
      loading-text="deleting…"
      :loading="deleting"
      @confirm="confirmDelete"
    />
  </div>
</template>
