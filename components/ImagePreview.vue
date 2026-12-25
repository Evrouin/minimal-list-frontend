<script setup lang="ts">
/**
 * ImagePreview: full-bleed image at the top of a note surface.
 * Props: src, removable?, padding? (the parent's padding in Tailwind units, default 5)
 * Emits: remove
 */
const props = defineProps<{ src: string; removable?: boolean; padding?: number }>()
defineEmits<{ remove: [] }>()

const pad = computed(() => `${(props.padding ?? 5) * 0.25}rem`)
</script>

<template>
  <div class="relative mb-1" :style="{ marginTop: `-${pad}`, marginLeft: `-${pad}`, marginRight: `-${pad}` }">
    <img alt="" :src="src" decoding="async" class="block h-32 w-full rounded-t-lg object-cover" >
    <button
      v-if="removable"
      type="button"
      class="absolute top-1 right-1 grid size-8 cursor-pointer place-items-center rounded-md bg-scrim text-sm text-[#fff]/80 transition-colors hover:text-[#fff] focus-ring"
      aria-label="remove image"
      title="remove image"
      @click="$emit('remove')"
    >
      <Icon name="uil:times" />
    </button>
  </div>
</template>
