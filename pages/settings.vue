<!-- Settings: profile, security, preferences, notifications, data, danger zone (components/settings/*). -->
<script setup lang="ts">
import { storeToRefs } from 'pinia'

useHead({ title: 'settings · minimal list' })

const authStore = useAuthStore()
const { user } = storeToRefs(authStore)
const loadError = ref('')

onMounted(async () => {
  try {
    // The middleware loaded the profile at boot; only refetch when it is older than 5 minutes.
    await authStore.fetchProfile({ maxAge: 5 * 60 * 1000 })
  } catch {
    if (!user.value) loadError.value = 'failed to load your account. try again.'
  }
})
</script>

<template>
  <div class="mx-auto w-full max-w-2xl px-4 pt-10 pb-16 sm:px-6">
    <PageHeader title="settings" />

    <AppSpinner v-if="!user && !loadError" class="py-10 text-ink-faint" />
    <p v-else-if="!user" class="py-10 text-center text-body text-danger-ink" role="alert">{{ loadError }}</p>

    <div v-else class="space-y-8">
      <SettingsProfileSection />
      <SettingsSecuritySection />
      <SettingsPreferencesSection />
      <SettingsNotificationsSection />
      <SettingsDataSection />
      <SettingsDangerZoneSection />
    </div>
  </div>
</template>
