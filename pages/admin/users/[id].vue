<script setup lang="ts">
import type { User } from '~/types/auth'

definePageMeta({ middleware: ['admin'], layout: 'admin' })

const route = useRoute()
const api = useAdminApi()
const user = ref<User | null>(null)
const isEditing = ref(false)
const successMsg = ref('')
const errorMsg = ref('')
const avatarError = ref(false)
const showDeleteDialog = ref(false)

watch(showDeleteDialog, (v) => {
  if (!v) {
    deletePassword.value = ''
    deletePasswordError.value = ''
  }
})

const editForm = reactive({ username: '', phone: '', bio: '' })

onMounted(async () => {
  try {
    user.value = await api.getUser(route.params.id as string)
    if (user.value) {
      editForm.username = user.value.username
      editForm.phone = user.value.phone
      editForm.bio = user.value.bio
    }
  } catch {
    errorMsg.value = 'failed to load user'
  }
})

const save = async () => {
  errorMsg.value = ''
  successMsg.value = ''
  try {
    user.value = await api.updateUser(route.params.id as string, editForm)
    successMsg.value = 'user updated.'
    isEditing.value = false
  } catch {
    errorMsg.value = 'failed to update user.'
  }
}

const deleting = ref(false)
const deletePassword = ref('')
const deletePasswordError = ref('')

const formatDate = (date: string) => new Date(date).toLocaleDateString()

const confirmDelete = async () => {
  if (!deletePassword.value) {
    deletePasswordError.value = 'password is required'
    return
  }
  deleting.value = true
  deletePasswordError.value = ''
  try {
    await api.deleteUser(route.params.id as string, deletePassword.value)
    navigateTo('/admin/users')
  } catch {
    deletePasswordError.value = 'incorrect password or failed to delete'
    deleting.value = false
  }
}

const settingsError = ref('')

const toggleField = async (field: 'is_active' | 'is_verified' | 'role', value: boolean | number) => {
  settingsError.value = ''
  try {
    user.value = await api.updateUser(route.params.id as string, { [field]: value })
  } catch (e: unknown) {
    // e.g. "You cannot deactivate or demote yourself."
    settingsError.value = (e as Error)?.message?.toLowerCase() || `failed to update ${field.replace('is_', '')}`
  }
}
</script>

<template>
  <div>
    <PageHeader title="user detail">
      <NuxtLink to="/admin/users" class="text-xs text-ink-subtle lowercase hover:text-white">back</NuxtLink>
    </PageHeader>

    <div v-if="!user && !errorMsg" class="flex justify-center items-center w-full py-4">
      <Icon
        name="uil:spinner-alt"
        class="animate-spin text-ink-subtle h-5 w-5"
      />
    </div>
    <div v-if="errorMsg && !user" class="p-4 text-xs text-red-400">{{ errorMsg }}</div>

    <template v-if="user">
      <!-- header card -->
      <div class="mb-3 rounded-lg bg-gray-700 p-5">
        <div class="flex items-center gap-4">
          <img
            v-if="(user.avatar || user.avatar_url) && !avatarError"
            alt=""
            :src="user.avatar || user.avatar_url"
            class="h-12 w-12 rounded-full object-cover"
            @error="avatarError = true"
          >
          <div v-else class="flex h-12 w-12 items-center justify-center rounded-full bg-gray-600 text-sm font-bold text-ink-muted">
            {{ (user.username || user.email)[0]?.toUpperCase() }}
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium text-white">{{ user.email }}</p>
            <p class="text-xs text-ink-subtle">{{ user.username || 'no username' }}</p>
          </div>
        </div>
        <div class="mt-4 flex flex-wrap gap-2">
          <PillBadge :color="user.is_active ? 'green' : 'red'" :label="user.is_active ? 'active' : 'deactivated'" />
          <PillBadge :color="user.is_verified ? 'green' : 'red'" :label="user.is_verified ? 'verified' : 'unverified'" />
          <PillBadge v-if="user.role === 1" color="yellow" label="admin" />
          <PillBadge
            v-if="user.scheduled_deletion_at"
            color="orange"
            :label="`pending deletion · ${formatDate(user.scheduled_deletion_at)}`"
          />
        </div>
      </div>

      <!-- info / edit card -->
      <div class="mb-3 rounded-lg bg-gray-700 p-5">
        <template v-if="!isEditing">
          <div class="space-y-3 text-xs">
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold tracking-wider text-ink-subtle lowercase">profile</p>
              <button class="cursor-pointer text-xs text-blue-300 lowercase hover:text-blue-200" @click="isEditing = true">edit</button>
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p class="text-xs text-ink-subtle">username</p>
                <p class="text-white">{{ user.username || '—' }}</p>
              </div>
              <div>
                <p class="text-xs text-ink-subtle">phone</p>
                <p class="text-white">{{ user.phone || '—' }}</p>
              </div>
              <div class="sm:col-span-2">
                <p class="text-xs text-ink-subtle">bio</p>
                <p class="text-white">{{ user.bio || '—' }}</p>
              </div>
            </div>
          </div>
        </template>

        <template v-if="isEditing">
          <p class="mb-3 text-xs font-bold tracking-wider text-ink-subtle lowercase">edit profile</p>
          <div class="space-y-3">
            <div>
              <label for="admin-username" class="mb-1 block text-xs text-ink-subtle">username</label>
              <input
                id="admin-username"
                v-model="editForm.username"
                class="w-full rounded-lg bg-gray-600 px-3 py-2 text-xs text-white placeholder-ink-faint focus:outline-none"
                placeholder="username"
              >
            </div>
            <div>
              <label for="admin-phone" class="mb-1 block text-xs text-ink-subtle">phone</label>
              <input
                id="admin-phone"
                v-model="editForm.phone"
                class="w-full rounded-lg bg-gray-600 px-3 py-2 text-xs text-white placeholder-ink-faint focus:outline-none"
                placeholder="phone"
              >
            </div>
            <div>
              <label for="admin-bio" class="mb-1 block text-xs text-ink-subtle">bio</label>
              <textarea
                id="admin-bio"
                v-model="editForm.bio"
                class="w-full resize-none rounded-lg bg-gray-600 px-3 py-2 text-xs text-white placeholder-ink-faint focus:outline-none"
                placeholder="bio"
                rows="3"
              />
            </div>
          </div>

          <span v-if="errorMsg" class="mt-2 block text-xs text-red-300">{{ errorMsg }}</span>
          <span v-if="successMsg" class="mt-2 block text-xs text-green-300">{{ successMsg }}</span>

          <div class="mt-4 flex gap-2">
            <button class="cursor-pointer rounded-lg bg-gray-600 px-4 py-2 text-xs text-white lowercase hover:bg-gray-500" @click="save">
              save
            </button>
            <button class="cursor-pointer rounded-lg px-4 py-2 text-xs text-ink-subtle lowercase hover:text-white" @click="isEditing = false">
              cancel
            </button>
          </div>
        </template>
      </div>

      <!-- account settings -->
      <div class="mb-3 rounded-lg bg-gray-700 p-5">
        <p class="mb-3 text-xs font-bold tracking-wider text-ink-subtle lowercase">account settings</p>
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs text-white">active</span>
            <ToggleSwitch :model-value="user.is_active" @update:model-value="toggleField('is_active', $event)" />
          </div>
          <div class="flex items-center justify-between">
            <span class="text-xs text-white">verified</span>
            <ToggleSwitch :model-value="user.is_verified" @update:model-value="toggleField('is_verified', $event)" />
          </div>
          <div class="flex items-center justify-between">
            <span class="text-xs text-white">admin</span>
            <ToggleSwitch :model-value="user.role === 1" color="yellow" @update:model-value="toggleField('role', $event ? 1 : 0)" />
          </div>
        </div>
        <span v-if="settingsError" class="mt-3 block text-xs text-red-300">{{ settingsError }}</span>
      </div>

      <!-- danger zone -->
      <div class="rounded-lg border border-red-500/20 bg-gray-700 p-5">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-xs font-medium text-red-300">delete user</p>
            <p class="text-xs text-ink-subtle">this action cannot be undone</p>
          </div>
          <button
            class="cursor-pointer rounded-lg bg-red-500/20 px-4 py-2 text-xs text-red-300 lowercase hover:bg-red-500/30"
            @click="showDeleteDialog = true"
          >
            delete
          </button>
        </div>
      </div>
    </template>

    <ConfirmDialog
      v-model="showDeleteDialog"
      title="delete user"
      :message="`permanently delete ${user?.email}? this cannot be undone.`"
      confirm-text="delete forever"
      :loading="deleting"
      @confirm="confirmDelete"
    >
      <div class="mb-4">
        <input
          v-model="deletePassword"
          type="password"
          placeholder="your password"
          class="w-full rounded-lg bg-gray-600 px-3 py-2 text-xs text-white placeholder-ink-faint focus:outline-none"
          @keydown.enter="confirmDelete"
        >
        <p v-if="deletePasswordError" class="mt-1 text-xs text-red-400">{{ deletePasswordError }}</p>
      </div>
    </ConfirmDialog>
  </div>
</template>
