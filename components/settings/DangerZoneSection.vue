<!--
  Settings › danger zone, ordered by severity: deactivate → clear all notes → delete account.
  Clear/delete dialogs offer "export first" and confirm with the password (password accounts) or by
  typing the account email (google-only accounts, which have no password).
-->
<script setup lang="ts">
import { storeToRefs } from 'pinia'

const authStore = useAuthStore()
const { user } = storeToRefs(authStore)
const api = useAuthApi()
const todoApi = useTodoApi()
const { notify } = useUndoToast()
const { exportNotes, exporting } = useNotesExport()

const onExportFirst = async () => {
  const ok = await exportNotes()
  notify(ok ? 'notes exported' : 'export failed. try again.', 3000, ok ? 'info' : 'error')
}

// Typed email confirmation for accounts without a password.
const emailMatches = (typed: string) => !!user.value?.email && typed.trim().toLowerCase() === user.value.email.toLowerCase()

// --- Deactivate ---
const showDeactivate = ref(false)
const deactivating = ref(false)
const deactivateError = ref('')
watch(showDeactivate, (v) => {
  if (!v) deactivateError.value = ''
})

const onDeactivate = async () => {
  deactivating.value = true
  deactivateError.value = ''
  try {
    await api.deactivateAccount()
    authStore.logout()
    navigateTo('/auth/login')
  } catch {
    deactivateError.value = 'failed to deactivate. try again.'
  } finally {
    deactivating.value = false
  }
}

// --- Clear all notes ---
const showClear = ref(false)
const clearPassword = ref('')
const clearEmail = ref('')
const clearError = ref('')
const clearing = ref(false)
const clearNeedsPassword = computed(() => !!user.value?.has_password)
watch(showClear, (v) => {
  if (!v) {
    clearPassword.value = ''
    clearEmail.value = ''
    clearError.value = ''
  }
})

const onClear = async () => {
  if (clearNeedsPassword.value && !clearPassword.value) {
    clearError.value = 'password is required'
    return
  }
  if (!clearNeedsPassword.value && !emailMatches(clearEmail.value)) {
    clearError.value = 'type your email to confirm'
    return
  }
  clearing.value = true
  clearError.value = ''
  try {
    await todoApi.clearTodos(clearPassword.value)
    // Every cached list is now wrong: drop them and refresh the folder counts.
    useTodoStore().resetCaches()
    useTodoStore().clearTodos()
    useFolderStore().revalidateSoon()
    showClear.value = false
    notify('all notes cleared', 3000, 'info')
  } catch (e: unknown) {
    clearError.value = (e as Error)?.message?.toLowerCase() || 'failed. check your password.'
  } finally {
    clearing.value = false
  }
}

// --- Delete account ---
const showDelete = ref(false)
const deletePassword = ref('')
const deleteEmail = ref('')
const deleteError = ref('')
const deleting = ref(false)
// OAuth-only users have no password; the backend only checks it for password users.
const deleteNeedsPassword = computed(() => user.value?.has_password !== false)
watch(showDelete, (v) => {
  if (!v) {
    deletePassword.value = ''
    deleteEmail.value = ''
    deleteError.value = ''
  }
})

const onDelete = async () => {
  if (deleteNeedsPassword.value && !deletePassword.value) {
    deleteError.value = 'password is required'
    return
  }
  if (!deleteNeedsPassword.value && !emailMatches(deleteEmail.value)) {
    deleteError.value = 'type your email to confirm'
    return
  }
  deleteError.value = ''
  deleting.value = true
  try {
    await authStore.deleteAccount(deleteNeedsPassword.value ? deletePassword.value : undefined)
    navigateTo('/auth/login')
  } catch (e: unknown) {
    deleteError.value = (e as Error)?.message?.toLowerCase() || 'failed to delete account.'
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <SettingsSection v-if="user" id="danger" title="danger zone" tone="danger">
    <SettingsRow label="deactivate account" hint="suspend your account and keep your notes. reactivate from the email link." stack>
      <AppButton size="sm" @click="showDeactivate = true">deactivate</AppButton>
    </SettingsRow>
    <SettingsRow label="clear all notes" hint="delete every note, recording and image forever" stack>
      <AppButton variant="danger" size="sm" @click="showClear = true">clear all notes</AppButton>
    </SettingsRow>
    <SettingsRow label="delete account" hint="your account and data are deleted after a 30-day grace period" stack>
      <AppButton variant="danger" size="sm" @click="showDelete = true">delete account</AppButton>
    </SettingsRow>
  </SettingsSection>

  <ConfirmDialog
    v-model="showDeactivate"
    title="deactivate account?"
    message="you are logged out and your account is suspended. your notes are kept. we email you a link to reactivate it anytime."
    confirm-text="deactivate"
    loading-text="deactivating…"
    :loading="deactivating"
    @confirm="onDeactivate"
  >
    <p v-if="deactivateError" class="mb-4 text-meta text-danger-ink" role="alert">{{ deactivateError }}</p>
  </ConfirmDialog>

  <ConfirmDialog
    v-model="showClear"
    title="clear all notes?"
    message="every note, recording and image is deleted forever, including archive and trash. this cannot be undone."
    confirm-text="clear all notes"
    loading-text="clearing…"
    :loading="clearing"
    @confirm="onClear"
  >
    <div class="mb-4 space-y-3">
      <AppButton variant="link" size="sm" :loading="exporting" loading-text="exporting…" @click="onExportFirst">
        <Icon name="uil:export" aria-hidden="true" /> export first
      </AppButton>
      <AppInput
        v-if="clearNeedsPassword"
        v-model="clearPassword"
        label="your password"
        type="password"
        password-toggle
        autocomplete="current-password"
        :error="clearError"
        @keydown.enter="onClear"
      />
      <template v-else>
        <p id="clear-email-label" class="text-meta text-ink-subtle">type <span class="text-ink">{{ user?.email }}</span> to confirm</p>
        <AppInput
        v-model="clearEmail"
        aria-labelledby="clear-email-label"
        type="email"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        :error="clearError"
        @keydown.enter="onClear"
        />
      </template>
    </div>
  </ConfirmDialog>

  <ConfirmDialog
    v-model="showDelete"
    title="delete account?"
    message="your account is scheduled for deletion in 30 days. we email you a link to cancel. after that, your account and all notes are deleted forever."
    confirm-text="delete account"
    loading-text="deleting…"
    :loading="deleting"
    @confirm="onDelete"
  >
    <div class="mb-4 space-y-3">
      <AppButton variant="link" size="sm" :loading="exporting" loading-text="exporting…" @click="onExportFirst">
        <Icon name="uil:export" aria-hidden="true" /> export first
      </AppButton>
      <AppInput
        v-if="deleteNeedsPassword"
        v-model="deletePassword"
        label="your password"
        type="password"
        password-toggle
        autocomplete="current-password"
        :error="deleteError"
        @keydown.enter="onDelete"
      />
      <template v-else>
        <p id="delete-email-label" class="text-meta text-ink-subtle">type <span class="text-ink">{{ user?.email }}</span> to confirm</p>
        <AppInput
        v-model="deleteEmail"
        aria-labelledby="delete-email-label"
        type="email"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        :error="deleteError"
        @keydown.enter="onDelete"
        />
      </template>
    </div>
  </ConfirmDialog>
</template>
