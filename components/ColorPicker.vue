<script setup lang="ts">
/**
 * ColorPicker: note color swatch that expands into the five note colors.
 * v-model: NoteColor (default 'default')
 */
import type { NoteColor } from '~/types/todo'

const model = defineModel<NoteColor>({ default: 'default' })
const open = ref(false)
const { theme } = useTheme()

// `default` follows the card surface token so it always matches the default card
const darkHex: Record<NoteColor, string> = { default: 'var(--color-surface)', red: '#3b1219', yellow: '#3d3419', green: '#1c3a2a', purple: '#3d1f3d' }
const lightHex: Record<NoteColor, string> = { default: 'var(--color-surface)', red: '#FCE8E6', yellow: '#FEF7E0', green: '#E6F4EA', purple: '#F3E8FD' }

const colors = computed(() =>
  (['default', 'red', 'yellow', 'green', 'purple'] as NoteColor[]).map((name) => ({
    name,
    hex: theme.value === 'light' ? lightHex[name] : darkHex[name],
  })),
)

const currentHex = computed(() => colors.value.find((c) => c.name === model.value)?.hex ?? colors.value[0]!.hex)

const pick = (color: NoteColor) => {
  model.value = color
  open.value = false
}

// 20px swatch with a 28px hit area
const swatch = "relative size-5 cursor-pointer rounded-full border transition-transform hover:scale-110 focus-ring before:absolute before:-inset-1 before:content-['']"
</script>

<template>
  <div class="relative flex items-center">
    <button
      type="button"
      :class="swatch"
      class="border-ink/25"
      :style="{ backgroundColor: currentHex }"
      :aria-label="`note color: ${model}`"
      :title="`note color: ${model}`"
      :aria-expanded="open"
      @click.stop="open = !open"
      @mousedown.prevent
    />
    <Transition name="fade">
      <div v-show="open" class="ml-2 flex items-center gap-2" role="group" aria-label="note colors">
        <button
          v-for="c in colors"
          :key="c.name"
          type="button"
          :class="[swatch, model === c.name ? 'border-ink' : 'border-ink/25']"
          :style="{ backgroundColor: c.hex }"
          :aria-label="c.name"
          :title="c.name"
          :aria-pressed="model === c.name"
          @click.stop="pick(c.name)"
          @mousedown.prevent
        />
      </div>
    </Transition>
  </div>
</template>
