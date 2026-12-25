<!-- Settings › profile: avatar (crop + upload), username, email + verified, phone, bio, inline edit. -->
<script setup lang="ts">
import { storeToRefs } from 'pinia'
import Cropper from 'cropperjs'
import 'cropperjs/dist/cropper.css'

const authStore = useAuthStore()
const { user, loading } = storeToRefs(authStore)

const isEditing = ref(false)
const statusMsg = ref('')
const errorMsg = ref('')
const avatarError = ref(false)
const avatarInput = ref<HTMLInputElement>()
const usernameInput = ref<{ focus: () => void } | null>(null)

const editForm = reactive({ username: '', phone: '', bio: '' })

const startEdit = () => {
  if (!user.value) return
  editForm.username = user.value.username ?? ''
  editForm.phone = user.value.phone ?? ''
  editForm.bio = user.value.bio ?? ''
  errorMsg.value = ''
  statusMsg.value = ''
  isEditing.value = true
  nextTick(() => usernameInput.value?.focus())
}

const saveProfile = async () => {
  errorMsg.value = ''
  statusMsg.value = ''
  try {
    await authStore.updateProfile({ ...editForm })
    statusMsg.value = 'profile updated.'
    isEditing.value = false
  } catch {
    errorMsg.value = 'failed to update profile.'
  }
}

// --- Avatar crop ---
const showCropper = ref(false)
const cropImageSrc = ref('')
const cropImgEl = ref<HTMLImageElement>()
const uploading = ref(false)
let cropper: Cropper | null = null

const onAvatarSelect = (e: Event) => {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  cropImageSrc.value = URL.createObjectURL(file)
  showCropper.value = true
  nextTick(() => {
    if (cropImgEl.value) {
      cropper = new Cropper(cropImgEl.value, {
        aspectRatio: 1,
        viewMode: 1,
        dragMode: 'move',
        cropBoxResizable: false,
        cropBoxMovable: false,
        background: false,
      })
    }
  })
}

const cancelCrop = () => {
  cropper?.destroy()
  cropper = null
  showCropper.value = false
  if (cropImageSrc.value) URL.revokeObjectURL(cropImageSrc.value)
  cropImageSrc.value = ''
  if (avatarInput.value) avatarInput.value.value = ''
}

const confirmCrop = async () => {
  if (!cropper) return
  uploading.value = true
  const canvas = cropper.getCroppedCanvas({ width: 256, height: 256 })
  canvas.toBlob(
    async (blob) => {
      if (!blob) {
        uploading.value = false
        return
      }
      const formData = new FormData()
      formData.append('avatar', blob, 'avatar.jpg')
      try {
        await authStore.updateProfile(formData)
        avatarError.value = false
      } catch {
        errorMsg.value = 'failed to upload avatar.'
      }
      uploading.value = false
      cancelCrop()
    },
    'image/jpeg',
    0.9,
  )
}

const initial = computed(() => (user.value?.username || user.value?.email || '?')[0]?.toUpperCase())
</script>

<template>
  <SettingsSection v-if="user" title="profile">
    <template #actions>
      <AppButton v-if="!isEditing" variant="ghost" size="sm" @click="startEdit">edit</AppButton>
    </template>

    <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
      <button
        type="button"
        class="group relative shrink-0 cursor-pointer rounded-full focus-ring"
        aria-label="change avatar"
        title="change avatar"
        @click="avatarInput?.click()"
      >
        <img
          v-if="(user.avatar || user.avatar_url) && !avatarError"
          alt=""
          :src="user.avatar || user.avatar_url"
          class="size-14 rounded-full object-cover"
          @error="avatarError = true"
        >
        <span v-else class="flex size-14 items-center justify-center rounded-full bg-surface-sunken text-lg font-bold text-ink-muted">
          {{ initial }}
        </span>
        <span
          class="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 text-[#fff] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          aria-hidden="true"
        >
          <Icon name="uil:camera" class="text-base" />
        </span>
      </button>
      <input ref="avatarInput" type="file" accept="image/*" class="hidden" tabindex="-1" aria-hidden="true" @change="onAvatarSelect" >
      <div class="min-w-0 flex-1">
        <p class="truncate text-title font-bold text-ink">{{ user.username || 'no username' }}</p>
        <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-ink-subtle">
          <span class="truncate">{{ user.email }}</span>
          <PillBadge :color="user.is_verified ? 'green' : 'orange'" :label="user.is_verified ? 'verified' : 'unverified'" />
        </p>
      </div>
    </div>

    <form v-if="isEditing" class="space-y-3 px-4 py-4 sm:px-5" @submit.prevent="saveProfile">
      <AppInput ref="usernameInput" v-model="editForm.username" label="username" name="username" autocomplete="username" maxlength="150" />
      <AppInput v-model="editForm.phone" label="phone" type="tel" name="phone" autocomplete="tel" inputmode="tel" />
      <AppInput v-model="editForm.bio" label="bio" multiline rows="3" maxlength="500" />
      <p v-if="errorMsg" class="text-meta text-danger-ink" role="alert">{{ errorMsg }}</p>
      <div class="flex justify-end gap-2 pt-1">
        <AppButton variant="ghost" @click="isEditing = false">cancel</AppButton>
        <AppButton variant="primary" type="submit" :loading="loading" loading-text="saving…">save</AppButton>
      </div>
    </form>

    <dl v-else class="grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-4 text-body sm:grid-cols-2 sm:px-5">
      <div>
        <dt class="text-meta text-ink-subtle">phone</dt>
        <dd class="text-ink">{{ user.phone || '—' }}</dd>
      </div>
      <div class="sm:col-span-2">
        <dt class="text-meta text-ink-subtle">bio</dt>
        <dd class="whitespace-pre-line text-ink">{{ user.bio || '—' }}</dd>
      </div>
      <p v-if="statusMsg" class="text-meta text-success sm:col-span-2" role="status">{{ statusMsg }}</p>
      <p v-if="errorMsg" class="text-meta text-danger-ink sm:col-span-2" role="alert">{{ errorMsg }}</p>
    </dl>
  </SettingsSection>

  <ModalOverlay :show="showCropper" label="crop avatar" backdrop-class="bg-black/70" @close="cancelCrop" @click.self="cancelCrop">
    <div class="mx-4 w-full max-w-sm rounded-lg bg-surface p-4 shadow-xl">
      <h3 class="mb-3 text-title font-bold text-ink lowercase">crop avatar</h3>
      <div class="mb-4 max-h-[60vh] overflow-hidden">
        <img ref="cropImgEl" alt="" :src="cropImageSrc" class="max-w-full" >
      </div>
      <div class="flex justify-end gap-2">
        <AppButton variant="ghost" size="sm" @click="cancelCrop">cancel</AppButton>
        <AppButton variant="primary" size="sm" :loading="uploading" loading-text="saving…" @click="confirmCrop">save</AppButton>
      </div>
    </div>
  </ModalOverlay>
</template>
