<!-- Settings › notifications: browser reminders (asks for permission when turned on). -->
<script setup lang="ts">
const supported = typeof Notification !== 'undefined'
const permission = ref<NotificationPermission | 'unsupported'>(supported ? Notification.permission : 'unsupported')
const enabled = ref(localStorage.getItem('notificationsEnabled') !== 'false' && permission.value === 'granted')

const hint = computed(() => {
  if (permission.value === 'unsupported') return 'this browser does not support notifications'
  if (permission.value === 'denied') return 'notifications are blocked. allow them in your browser settings.'
  return 'show a notification when a reminder is due'
})

const setEnabled = async (value: boolean) => {
  if (!value) {
    enabled.value = false
    localStorage.setItem('notificationsEnabled', 'false')
    return
  }
  if (!supported) return
  if (Notification.permission !== 'granted') {
    permission.value = await Notification.requestPermission()
    if (permission.value !== 'granted') return
  }
  enabled.value = true
  localStorage.setItem('notificationsEnabled', 'true')
}
</script>

<template>
  <SettingsSection title="notifications">
    <SettingsRow label="browser reminders" label-id="settings-notifications" :hint="hint">
      <ToggleSwitch
        :model-value="enabled"
        color="accent"
        :disabled="permission === 'unsupported' || permission === 'denied'"
        aria-labelledby="settings-notifications"
        aria-describedby="settings-notifications-hint"
        @update:model-value="setEnabled"
      />
    </SettingsRow>
  </SettingsSection>
</template>
