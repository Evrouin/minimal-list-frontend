<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

const authStore = useAuthStore()
const route = useRoute()

const form = reactive({
  token: (route.params.token as string) || '',
  new_password: '',
  new_password2: '',
})
const successMsg = ref('')
const errorMsg = ref('')

const loading = ref(false)

const handleSubmit = async () => {
  errorMsg.value = ''
  successMsg.value = ''

  if (form.new_password.length < 8) {
    errorMsg.value = 'password must be at least 8 characters'
    return
  }
  if (!/(?=.*[a-zA-Z])(?=.*\d)(?=.*[^a-zA-Z0-9])/.test(form.new_password)) {
    errorMsg.value = 'password must include letters, numbers, and a special character'
    return
  }
  if (form.new_password !== form.new_password2) {
    errorMsg.value = "passwords don't match"
    return
  }

  loading.value = true
  try {
    const res = await authStore.confirmPasswordReset(form)
    successMsg.value = res.message || 'password reset successfully.'
    setTimeout(() => navigateTo('/auth/login'), 1500)
  } catch {
    errorMsg.value = 'invalid or expired token.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthFormCard title="reset password" link-to="/auth/login" link-label="login">
    <form @submit.prevent="handleSubmit">
      <div class="space-y-4">
        <div>
          <label for="reset-password" class="mb-1 block text-xs text-ink-subtle">new password</label>
          <input
            id="reset-password"
            v-model="form.new_password"
            type="password"
            placeholder="min 8 characters"
            class="w-full rounded-lg bg-gray-600 px-3 py-4 text-xs text-white placeholder-ink-faint focus:outline-none md:py-2"
          >
        </div>
        <div>
          <label for="reset-password2" class="mb-1 block text-xs text-ink-subtle">confirm password</label>
          <input
            id="reset-password2"
            v-model="form.new_password2"
            type="password"
            placeholder="confirm password"
            class="w-full rounded-lg bg-gray-600 px-3 py-4 text-xs text-white placeholder-ink-faint focus:outline-none md:py-2"
          >
        </div>
      </div>

      <div v-if="errorMsg" class="mt-4 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">{{ errorMsg }}</div>
      <div v-if="successMsg" class="mt-4 rounded-lg bg-green-500/10 px-3 py-2 text-xs text-green-300">{{ successMsg }}</div>

      <button
        type="submit"
        :disabled="loading"
        class="mt-5 w-full cursor-pointer rounded-lg bg-gray-600 px-4 py-4 text-xs text-white lowercase transition-colors hover:bg-gray-500 disabled:opacity-50 md:py-2.5"
      >
        <Icon v-if="loading" name="uil:spinner-alt" class="animate-spin" />
        <span v-else>reset password</span>
      </button>
    </form>
  </AuthFormCard>
</template>
