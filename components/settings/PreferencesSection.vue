<!-- Settings › preferences: theme (dark · light · system), default note color, haptics (native), note count. -->
<script setup lang="ts">
import type { NoteColor } from '~/types/todo'
import type { ThemePreference } from '~/composables/useTheme'

const { preference, setPreference } = useTheme()
const { showNoteCount, hapticsEnabled, defaultNoteColor, noteColorNames, setShowNoteCount, setHapticsEnabled, setDefaultNoteColor } = useSettings()
const noteColors = useNoteColors()
const isNative = isNativeApp()

const themeOptions: { value: ThemePreference; label: string; icon: string }[] = [
  { value: 'dark', label: 'dark', icon: 'uil:moon' },
  { value: 'light', label: 'light', icon: 'uil:sun' },
  { value: 'system', label: 'system', icon: 'uil:desktop' },
]

// Radio-group keyboard pattern: arrows move and select, one tab stop.
const onRadioKeydown = <T,>(e: KeyboardEvent, values: readonly T[], current: T, select: (v: T) => void) => {
  const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End']
  if (!keys.includes(e.key)) return
  e.preventDefault()
  const i = values.indexOf(current)
  let next = i
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % values.length
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + values.length) % values.length
  else if (e.key === 'Home') next = 0
  else next = values.length - 1
  select(values[next]!)
  nextTick(() => (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
}
const themeValues = themeOptions.map((o) => o.value)
</script>

<template>
  <SettingsSection title="preferences">
    <SettingsRow label="theme" label-id="settings-theme" :hint="preference === 'system' ? 'follows your device' : undefined" stack>
      <div
        role="radiogroup"
        aria-labelledby="settings-theme"
        class="inline-flex rounded-md border border-line bg-surface-sunken p-0.5"
        @keydown="onRadioKeydown($event, themeValues, preference, setPreference)"
      >
        <button
          v-for="opt in themeOptions"
          :key="opt.value"
          type="button"
          role="radio"
          :aria-checked="preference === opt.value"
          :tabindex="preference === opt.value ? 0 : -1"
          class="flex h-8 cursor-pointer items-center gap-1.5 rounded-sm px-3 text-meta lowercase transition-colors duration-fast focus-ring-inset pointer-coarse:h-10"
          :class="preference === opt.value ? 'bg-surface text-ink shadow-sm' : 'text-ink-subtle hover:text-ink'"
          @click="setPreference(opt.value)"
        >
          <Icon :name="opt.icon" class="text-sm" aria-hidden="true" />
          {{ opt.label }}
        </button>
      </div>
    </SettingsRow>

    <SettingsRow label="default note color" label-id="settings-color" hint="used for new notes" stack>
      <div
        role="radiogroup"
        aria-labelledby="settings-color"
        class="flex items-center gap-2"
        @keydown="onRadioKeydown($event, noteColorNames, defaultNoteColor, setDefaultNoteColor)"
      >
        <button
          v-for="name in noteColorNames"
          :key="name"
          type="button"
          role="radio"
          :aria-checked="defaultNoteColor === name"
          :aria-label="name"
          :title="name"
          :tabindex="defaultNoteColor === name ? 0 : -1"
          class="flex size-7 cursor-pointer items-center justify-center rounded-full border transition-transform duration-fast hover:scale-110 focus-ring pointer-coarse:size-9"
          :class="[noteColors[name as NoteColor]?.bg, defaultNoteColor === name ? 'border-ink ring-1 ring-ink' : 'border-line']"
          @click="setDefaultNoteColor(name)"
        >
          <Icon v-if="defaultNoteColor === name" name="uil:check" class="text-sm text-ink" aria-hidden="true" />
        </button>
      </div>
    </SettingsRow>

    <SettingsRow v-if="isNative" label="haptic feedback" label-id="settings-haptics" hint="vibrate on taps and drags">
      <ToggleSwitch :model-value="hapticsEnabled" color="accent" aria-labelledby="settings-haptics" @update:model-value="setHapticsEnabled" />
    </SettingsRow>

    <SettingsRow label="show note count" label-id="settings-count" hint="counts next to folders in the sidebar">
      <ToggleSwitch :model-value="showNoteCount" color="accent" aria-labelledby="settings-count" @update:model-value="setShowNoteCount" />
    </SettingsRow>
  </SettingsSection>
</template>
