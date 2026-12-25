<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="show" class="fixed inset-0 flex items-center justify-center" :class="[raised ? 'z-modal-raised' : 'z-modal', backdropClass ?? 'bg-black/60']" v-bind="$attrs">
        <slot />
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
defineProps<{
  show: boolean
  backdropClass?: string
  raised?: boolean
}>()
defineOptions({ inheritAttrs: false })
</script>
