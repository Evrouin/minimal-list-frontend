<!--
  ToggleSwitch: on/off switch for every boolean setting.

  Props
    modelValue: boolean            v-model
    color?: 'green' | 'yellow' | 'accent'   "on" fill, default 'green'
    disabled?: boolean
  Accessibility
    role="switch" + aria-checked. Give it a name: aria-label="…" or aria-labelledby="<id of visible text>".
    Other attrs pass through to the <button>.
-->
<script setup lang="ts">
const props = defineProps<{
  modelValue: boolean
  color?: 'green' | 'yellow' | 'accent'
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const onColors = { green: 'bg-green-500', yellow: 'bg-yellow-500', accent: 'bg-accent' } as const
const bg = computed(() => (props.modelValue ? onColors[props.color ?? 'green'] : 'bg-ink/25'))
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="modelValue"
    :disabled="disabled"
    class="relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-fast focus-ring disabled:cursor-not-allowed disabled:opacity-50"
    :class="bg"
    @click="emit('update:modelValue', !modelValue)"
  >
    <span
      class="absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-[#fff] shadow-sm transition-transform duration-fast"
      :class="modelValue ? 'translate-x-4' : ''"
    />
  </button>
</template>
