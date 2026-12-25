<script setup lang="ts">
import type { User } from '~/types/auth'
import { formatDate } from '~/utils/formatDate'

definePageMeta({ middleware: ['admin'], layout: 'admin' })

const route = useRoute()
const api = useAdminApi()
const authStore = useAuthStore()
const user = ref<User | null>(null)
const isEditing = ref(false)
const successMsg = ref('')
const errorMsg = ref('')
const loadError = ref('')
const avatarError = ref(false)
const saving = ref(false)

const editForm = reactive({ username: '', phone: '', bio: '' })
const userId = computed(() => route.params.id as string)
const isSelf = computed(() => !!user.value && user.value.uuid === authStore.user?.uuid)

onMounted(async () => {
  try {
    user.value = await api.getUser(userId.value)
  } catch {
    loadError.value = 'failed to load user'
  }
})

const startEdit = () => {
  if (!user.value) return
  editForm.username = user.value.username ?? ''
  editForm.phone = user.value.phone ?? ''
  editForm.bio = user.value.bio ?? ''
  errorMsg.value = ''
  successMsg.value = ''
  isEditing.value = true
}

const save = async () => {
  errorMsg.value = ''
  successMsg.value = ''
  saving.value = true
  try {
    user.value = await api.updateUser(userId.value, { ...editForm })
    successMsg.value = 'user updated.'
    isEditing.value = false
  } catch {
    errorMsg.value = 'failed to update user.'
  } finally {
    saving.value = false
  }
}

const settingsError = ref('')

const toggleField = async (field: 'is_active' | 'is_verified' | 'role', value: boolean | number) => {
  settingsError.value = ''
  try {
    user.value = await api.updateUser(userId.value, { [field]: value })
  } catch (e: unknown) {
    // e.g. "You cannot deactivate or demote yourself."
    settingsError.value = (e as Error)?.message?.toLowerCase() || `failed to update ${field.replace('is_', '')}`
  }
}

// --- Delete: typed email + admin password ---
const showDeleteDialog = ref(false)
const deleting = ref(false)
const deleteConfirmText = ref('')
const deletePassword = ref('')
const deleteError = ref('')
const deleteEmailError = ref('')

watch(showDeleteDialog, (v) => {
  if (!v) {
    deleteConfirmText.value = ''
    deletePassword.value = ''
    deleteError.value = ''
    deleteEmailError.value = ''
  }
})

const confirmDelete = async () => {
  if (!user.value) return
  deleteEmailError.value = ''
  deleteError.value = ''
  if (deleteConfirmText.value.trim().toLowerCase() !== user.value.email.toLowerCase()) {
    deleteEmailError.value = 'the email does not match'
    return
  }
  if (!deletePassword.value) {
    deleteError.value = 'your password is required'
    return
  }
  deleting.value = true
  deleteError.value = ''
  try {
    await api.deleteUser(userId.value, deletePassword.value)
    navigateTo('/admin/users')
  } catch {
    deleteError.value = 'incorrect password or failed to delete'
    deleting.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader title="user" menu>
      <template #prepend>
        <AppButton variant="ghost" icon to="/admin/users" aria-label="back to users" title="back to users">
          <Icon name="uil:arrow-left" class="text-xl" />
        </AppButton>
      </template>
    </PageHeader>

    <AppSpinner v-if="!user && !loadError" class="py-6 text-ink-subtle" />
    <p v-if="loadError && !user" class="py-4 text-body text-danger-ink" role="alert">{{ loadError }}</p>

    <div v-if="user" class="max-w-2xl space-y-8">
      <SettingsSection id="admin-profile" title="profile">
        <template #actions>
          <AppButton v-if="!isEditing" variant="ghost" size="sm" @click="startEdit">edit</AppButton>
        </template>

        <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
          <img
            v-if="(user.avatar || user.avatar_url) && !avatarError"
            alt=""
            :src="user.avatar || user.avatar_url"
            class="size-12 rounded-full object-cover"
            @error="avatarError = true"
          >
          <span v-else class="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-title font-bold text-ink-muted">
            {{ (user.username || user.email)[0]?.toUpperCase() }}
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-title font-bold text-ink">{{ user.email }}</p>
            <p class="truncate text-meta text-ink-subtle">{{ user.username || 'no username' }} · joined {{ formatDate(user.created_at) }}</p>
            <div class="mt-2 flex flex-wrap gap-1.5">
              <PillBadge v-if="!user.is_active" color="red" label="deactivated" />
              <PillBadge v-if="!user.is_verified" color="muted" label="unverified" />
              <PillBadge v-if="user.role === 1" color="yellow" label="admin" />
              <PillBadge v-if="user.scheduled_deletion_at" color="orange" :label="`pending deletion · ${formatDate(user.scheduled_deletion_at)}`" />
            </div>
          </div>
        </div>

        <form v-if="isEditing" class="space-y-3 px-4 py-4 sm:px-5" @submit.prevent="save">
          <AppInput v-model="editForm.username" label="username" autocomplete="off" />
          <AppInput v-model="editForm.phone" label="phone" type="tel" autocomplete="off" />
          <AppInput v-model="editForm.bio" label="bio" multiline rows="3" />
          <p v-if="errorMsg" class="text-meta text-danger-ink" role="alert">{{ errorMsg }}</p>
          <div class="flex justify-end gap-2">
            <AppButton variant="ghost" @click="isEditing = false">cancel</AppButton>
            <AppButton variant="primary" type="submit" :loading="saving" loading-text="saving…">save</AppButton>
          </div>
        </form>
        <dl v-else class="grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-4 text-body sm:grid-cols-2 sm:px-5">
          <div>
            <dt class="text-meta text-ink-subtle">username</dt>
            <dd class="text-ink">{{ user.username || '—' }}</dd>
          </div>
          <div>
            <dt class="text-meta text-ink-subtle">phone</dt>
            <dd class="text-ink">{{ user.phone || '—' }}</dd>
          </div>
          <div class="sm:col-span-2">
            <dt class="text-meta text-ink-subtle">bio</dt>
            <dd class="whitespace-pre-line text-ink">{{ user.bio || '—' }}</dd>
          </div>
          <p v-if="successMsg" class="text-meta text-success sm:col-span-2" role="status">{{ successMsg }}</p>
        </dl>
      </SettingsSection>

      <SettingsSection id="admin-access" title="access">
        <SettingsRow label="active" label-id="admin-active" hint="deactivated users cannot log in">
          <ToggleSwitch :model-value="user.is_active" aria-labelledby="admin-active" @update:model-value="toggleField('is_active', $event)" />
        </SettingsRow>
        <SettingsRow label="verified" label-id="admin-verified" hint="email address confirmed">
          <ToggleSwitch :model-value="user.is_verified" aria-labelledby="admin-verified" @update:model-value="toggleField('is_verified', $event)" />
        </SettingsRow>
        <SettingsRow label="admin" label-id="admin-role" hint="can open this admin area">
          <ToggleSwitch
            :model-value="user.role === 1"
            color="yellow"
            aria-labelledby="admin-role"
            @update:model-value="toggleField('role', $event ? 1 : 0)"
          />
        </SettingsRow>
        <p v-if="settingsError" class="px-4 py-3 text-meta text-danger-ink sm:px-5" role="alert">{{ settingsError }}</p>
      </SettingsSection>

      <SettingsSection v-if="!isSelf" id="admin-danger" title="danger zone" tone="danger">
        <SettingsRow label="delete user" hint="deletes the account and all its notes forever" stack>
          <AppButton variant="danger" size="sm" @click="showDeleteDialog = true">delete user</AppButton>
        </SettingsRow>
      </SettingsSection>
    </div>

    <ConfirmDialog
      v-model="showDeleteDialog"
      title="delete user forever?"
      message="the account and all of its notes are deleted now. there is no grace period and no undo."
      confirm-text="delete forever"
      loading-text="deleting…"
      :loading="deleting"
      @confirm="confirmDelete"
    >
      <div class="mb-4 space-y-3">
        <p id="admin-delete-email-label" class="text-meta text-ink-subtle">type <span class="text-ink">{{ user?.email }}</span> to confirm</p>
        <AppInput
          v-model="deleteConfirmText"
          aria-labelledby="admin-delete-email-label"
          type="email"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          :error="deleteEmailError"
        />
        <AppInput
          v-model="deletePassword"
          label="your password"
          type="password"
          password-toggle
          autocomplete="current-password"
          :error="deleteError"
          @keydown.enter="confirmDelete"
        />
      </div>
    </ConfirmDialog>
  </div>
</template>
