<script setup lang="ts">
definePageMeta({ middleware: ['admin'], layout: 'admin' })

const api = useAdminApi()
const form = reactive({
  email: '',
  username: '',
  password: '',
  role: 0,
  is_verified: false,
})
const errorMsg = ref('')
const successMsg = ref('')
const submitting = ref(false)

const handleCreate = async () => {
  errorMsg.value = ''
  successMsg.value = ''

  if (!form.email.trim()) {
    errorMsg.value = 'email is required'
    return
  }
  if (!form.username.trim()) {
    errorMsg.value = 'username is required'
    return
  }
  if (form.password.length < 8) {
    errorMsg.value = 'password must be at least 8 characters'
    return
  }
  if (!/(?=.*[a-zA-Z])(?=.*\d)(?=.*[^a-zA-Z0-9])/.test(form.password)) {
    errorMsg.value = 'password must include letters, numbers, and a special character'
    return
  }

  submitting.value = true
  try {
    await api.createUser(form)
    successMsg.value = 'user created.'
    setTimeout(() => navigateTo('/admin/users'), 800)
  } catch (e: unknown) {
    const msg = (e as Error)?.message || ''
    if (msg.includes('email')) errorMsg.value = 'email already exists'
    else if (msg.includes('username')) errorMsg.value = 'username already exists'
    else errorMsg.value = msg.toLowerCase() || 'failed to create user.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader title="create user" menu>
      <template #prepend>
        <AppButton variant="ghost" icon to="/admin/users" aria-label="back to users" title="back to users">
          <Icon name="uil:arrow-left" class="text-xl" />
        </AppButton>
      </template>
    </PageHeader>

    <form class="max-w-2xl space-y-8" novalidate @submit.prevent="handleCreate">
      <SettingsSection id="create-account" title="account">
        <div class="space-y-3 px-4 py-4 sm:px-5">
          <AppInput v-model="form.email" label="email" type="email" name="email" autocomplete="off" autocapitalize="off" inputmode="email" required />
          <AppInput v-model="form.username" label="username" name="username" autocomplete="off" autocapitalize="off" required />
          <AppInput
            v-model="form.password"
            label="password"
            type="password"
            password-toggle
            name="new-password"
            autocomplete="new-password"
            hint="at least 8 characters, with a letter, a number and a symbol"
            required
          />
        </div>
      </SettingsSection>

      <SettingsSection id="create-permissions" title="permissions">
        <SettingsRow label="verified" label-id="create-verified" hint="skip the email confirmation">
          <ToggleSwitch v-model="form.is_verified" aria-labelledby="create-verified" />
        </SettingsRow>
        <SettingsRow label="admin" label-id="create-admin" hint="can open this admin area">
          <ToggleSwitch :model-value="form.role === 1" color="yellow" aria-labelledby="create-admin" @update:model-value="form.role = $event ? 1 : 0" />
        </SettingsRow>
      </SettingsSection>

      <p v-if="errorMsg" class="text-meta text-danger-ink" role="alert">{{ errorMsg }}</p>
      <p v-if="successMsg" class="text-meta text-success" role="status">{{ successMsg }}</p>

      <div class="flex items-center justify-end gap-2">
        <AppButton variant="ghost" to="/admin/users">cancel</AppButton>
        <AppButton variant="primary" type="submit" :loading="submitting" loading-text="creating…">create user</AppButton>
      </div>
    </form>
  </div>
</template>
