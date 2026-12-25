<!--
  Settings › security: password (collapsed behind a button), biometric unlock (native + enrolled only),
  active sessions (dialog), connected accounts, log out.
-->
<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { Session } from '~/types/auth'

const authStore = useAuthStore()
const { user, loading } = storeToRefs(authStore)
const api = useAuthApi()
const { timeAgo, now } = useTimeAgo()

// --- Password ---
const passwordOpen = ref(false)
const passwordForm = reactive({ current_password: '', new_password: '', confirm_password: '' })
const passwordMsg = ref('')
const passwordError = ref('')
const PASSWORD_HINT = 'at least 8 characters, with a letter, a number and a symbol'

const resetPasswordForm = () => {
  passwordForm.current_password = ''
  passwordForm.new_password = ''
  passwordForm.confirm_password = ''
  passwordError.value = ''
}

const togglePassword = () => {
  passwordOpen.value = !passwordOpen.value
  passwordMsg.value = ''
  if (!passwordOpen.value) resetPasswordForm()
}

const handleChangePassword = async () => {
  passwordError.value = ''
  passwordMsg.value = ''
  if (passwordForm.new_password.length < 8) {
    passwordError.value = 'password must be at least 8 characters'
    return
  }
  if (!/(?=.*[a-zA-Z])(?=.*\d)(?=.*[^a-zA-Z0-9])/.test(passwordForm.new_password)) {
    passwordError.value = 'password must include letters, numbers, and a special character'
    return
  }
  if (passwordForm.new_password !== passwordForm.confirm_password) {
    passwordError.value = "passwords don't match"
    return
  }
  try {
    const payload: { new_password: string; confirm_password: string; current_password?: string } = {
      new_password: passwordForm.new_password,
      confirm_password: passwordForm.confirm_password,
    }
    if (user.value?.has_password) payload.current_password = passwordForm.current_password
    const res = await authStore.setPassword(payload)
    resetPasswordForm()
    passwordOpen.value = false
    passwordMsg.value = res.message?.toLowerCase() || 'password updated.'
  } catch {
    passwordError.value = user.value?.has_password ? 'wrong current password.' : 'failed to set password.'
  }
}

// --- Biometrics (BR-15): shown only on native devices with enrolled biometrics ---
const biometricSupported = ref(false)
const biometricMsg = ref('')
onMounted(async () => {
  if (!isNativeApp()) return
  biometricSupported.value = await isBiometryAvailable()
})

const toggleBiometrics = async () => {
  biometricMsg.value = ''
  if (authStore.biometricEnabled) {
    authStore.setBiometrics(false)
    return
  }
  // Confirm the user can pass the prompt before relying on it.
  const result = await promptBiometric('confirm to enable biometric unlock')
  if (result === 'success') authStore.setBiometrics(true)
  else if (result !== 'cancelled') biometricMsg.value = 'biometric check failed. try again.'
}

// --- Sessions ---
const showSessions = ref(false)
const revokingId = ref<number | null>(null)
const revokingOthersLoading = ref(false)
const sessions = ref<Session[]>([])
const sessionsLoading = ref(false)
const sessionsError = ref('')

const refreshToken = () => {
  try {
    return JSON.parse(localStorage.getItem('auth_tokens') || '{}').refresh as string | undefined
  } catch {
    return undefined
  }
}

const openSessions = async () => {
  showSessions.value = true
  sessionsLoading.value = true
  sessionsError.value = ''
  try {
    const res = await api.listSessions(refreshToken())
    const raw = res as { data?: Session[]; results?: Session[] } | Session[]
    const list = Array.isArray(raw) ? raw : (raw.data ?? raw.results ?? [])
    const sorted = [...list].sort((a, b) => new Date(b.last_active_at).getTime() - new Date(a.last_active_at).getTime())
    sessions.value = [...sorted.filter((s) => s.is_current), ...sorted.filter((s) => !s.is_current)]
  } catch {
    sessions.value = []
    sessionsError.value = 'failed to load sessions'
  } finally {
    sessionsLoading.value = false
  }
}

const revokeSession = async (id: number) => {
  try {
    revokingId.value = id
    await api.revokeSession(id)
    sessions.value = sessions.value.filter((s) => s.id !== id)
  } catch {
    sessionsError.value = 'failed to log out that device'
  } finally {
    revokingId.value = null
  }
}

const revokeOtherSessions = async () => {
  const refresh = refreshToken()
  if (!refresh) return
  try {
    revokingOthersLoading.value = true
    await api.revokeOtherSessions(refresh)
    sessions.value = sessions.value.filter((s) => s.is_current)
  } catch {
    sessionsError.value = 'failed to log out other devices'
  } finally {
    revokingOthersLoading.value = false
  }
}

const deviceIcon = (type: string) => {
  if (type === 'mobile') return 'uil:mobile-android'
  if (type === 'tablet') return 'uil:tablet'
  return 'uil:desktop'
}

const handleLogout = () => {
  authStore.logout()
  navigateTo('/auth/login')
}
</script>

<template>
  <SettingsSection v-if="user" title="security">
    <SettingsRow
      label="password"
      :hint="user.has_password ? 'used to log in with your email' : 'you log in with google. set a password to also log in with email.'"
    >
      <AppButton size="sm" :aria-expanded="passwordOpen" aria-controls="settings-password-form" @click="togglePassword">
        {{ passwordOpen ? 'cancel' : user.has_password ? 'change' : 'set password' }}
      </AppButton>
      <template #below>
        <p v-if="passwordMsg && !passwordOpen" class="mt-2 text-meta text-success" role="status">{{ passwordMsg }}</p>
        <form v-if="passwordOpen" id="settings-password-form" class="mt-4 space-y-3" @submit.prevent="handleChangePassword">
          <!-- hidden username helps password managers pair the new password with the account -->
          <input type="text" name="username" autocomplete="username" :value="user.email" class="hidden" tabindex="-1" aria-hidden="true" readonly >
          <AppInput
            v-if="user.has_password"
            v-model="passwordForm.current_password"
            label="current password"
            type="password"
            password-toggle
            name="current-password"
            autocomplete="current-password"
            autofocus
          />
          <AppInput
            v-model="passwordForm.new_password"
            label="new password"
            type="password"
            password-toggle
            name="new-password"
            autocomplete="new-password"
            :hint="PASSWORD_HINT"
          />
          <AppInput
            v-model="passwordForm.confirm_password"
            label="confirm new password"
            type="password"
            password-toggle
            name="confirm-password"
            autocomplete="new-password"
          />
          <p v-if="passwordError" class="text-meta text-danger-ink" role="alert">{{ passwordError }}</p>
          <div class="flex justify-end">
            <AppButton variant="primary" type="submit" :loading="loading" loading-text="saving…">
              {{ user.has_password ? 'update password' : 'set password' }}
            </AppButton>
          </div>
        </form>
      </template>
    </SettingsRow>

    <SettingsRow v-if="biometricSupported" label="biometric unlock" label-id="settings-biometric" hint="unlock the app with your fingerprint or face">
      <ToggleSwitch
        :model-value="authStore.biometricEnabled"
        aria-labelledby="settings-biometric"
        aria-describedby="settings-biometric-hint"
        @update:model-value="toggleBiometrics"
      />
      <template v-if="biometricMsg" #below>
        <p class="mt-2 text-meta text-danger-ink" role="alert">{{ biometricMsg }}</p>
      </template>
    </SettingsRow>

    <SettingsRow label="active sessions" hint="devices where you are logged in">
      <AppButton size="sm" @click="openSessions">manage</AppButton>
    </SettingsRow>

    <SettingsRow label="connected accounts">
      <span v-if="user.has_password" class="flex items-center gap-1.5 text-meta text-ink-subtle">
        <Icon name="uil:envelope" class="text-base" aria-hidden="true" /> email
      </span>
      <span class="flex items-center gap-1.5 text-meta text-ink-subtle">
        <Icon name="logos:google-icon" class="text-sm" aria-hidden="true" /> google
      </span>
    </SettingsRow>

    <SettingsRow label="log out" hint="log out on this device">
      <AppButton size="sm" @click="handleLogout">
        <Icon name="uil:sign-out-alt" class="text-sm" aria-hidden="true" /> log out
      </AppButton>
    </SettingsRow>
  </SettingsSection>

  <ModalOverlay :show="showSessions" labelledby="sessions-title" @close="showSessions = false" @click.self="showSessions = false">
    <div class="mx-4 w-full max-w-md rounded-lg bg-surface p-5 shadow-xl">
      <div class="mb-4 flex items-center justify-between">
        <h3 id="sessions-title" class="text-title font-bold text-ink lowercase">active sessions</h3>
        <AppButton variant="ghost" size="sm" icon aria-label="close" @click="showSessions = false">
          <Icon name="uil:times" class="text-base" />
        </AppButton>
      </div>

      <AppSpinner v-if="sessionsLoading" class="py-6 text-ink-faint" />
      <p v-else-if="sessions.length === 0" class="py-6 text-center text-body text-ink-subtle lowercase">
        {{ sessionsError || 'no sessions found' }}
      </p>

      <ul v-else class="max-h-[60vh] space-y-2 overflow-y-auto">
        <li v-for="session in sessions" :key="session.id" class="flex items-center gap-3 rounded-md border border-line bg-surface-sunken px-3 py-2.5">
          <Icon :name="deviceIcon(session.device_type)" class="shrink-0 text-lg text-ink-subtle" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-body text-ink">{{ session.device_name }}</p>
            <p class="truncate text-meta text-ink-subtle">
              {{ session.ip_address }} ·
              <span v-if="session.is_current" class="text-success">this device</span>
              <span v-else>{{ now ? timeAgo(session.last_active_at) : '' }}</span>
            </p>
          </div>
          <AppButton
            v-if="!session.is_current"
            variant="ghost"
            size="sm"
            :loading="revokingId === session.id"
            :aria-label="`log out ${session.device_name}`"
            @click="revokeSession(session.id)"
          >
            log out
          </AppButton>
        </li>
      </ul>
      <p v-if="sessionsError && sessions.length" class="mt-3 text-meta text-danger-ink" role="alert">{{ sessionsError }}</p>

      <AppButton
        v-if="sessions.length > 1"
        variant="danger"
        block
        class="mt-4"
        :loading="revokingOthersLoading"
        loading-text="logging out…"
        @click="revokeOtherSessions"
      >
        log out all other devices
      </AppButton>
    </div>
  </ModalOverlay>
</template>
