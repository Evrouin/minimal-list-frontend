<!--
  AppInput: labelled text field (input or textarea).

  Props
    modelValue: string | number | null        v-model
    variant?: 'filled' | 'underline'          default 'filled'
      filled     sunken fill + line border, inset accent ring on focus (forms, settings, admin)
      underline  transparent with a bottom border that turns accent on focus (composers, titles)
    label?: string          visible <label> above the field (lowercase UI copy)
    hint?: string           helper text under the field (linked via aria-describedby)
    error?: string          error text under the field; sets aria-invalid and a danger border
    id?: string             defaults to an auto id (useId)
    type?: string           input type, default 'text'
    passwordToggle?: boolean  with type="password": adds a tabbable show/hide button
                              (aria-label "show password", aria-pressed = visible)
    multiline?: boolean     render a <textarea> (pass rows via attrs)
    size?: 'md' | 'lg'      filled height: md = 40px (44px below md), lg = 44px (48px below md, auth forms)
  Attrs
    `class` / `style` go on the wrapper. Everything else (placeholder, name, autocomplete, inputmode,
    autocapitalize, required, maxlength, @keydown, …) goes on the <input>/<textarea>. A passed
    aria-describedby is merged with the hint/error id.
  Exposes
    focus(), el (the native element)
-->
<template>
  <div :class="attrs.class" :style="attrs.style as StyleValue">
    <label v-if="label" :for="inputId" class="mb-1 block text-meta text-ink-subtle lowercase">{{ label }}</label>
    <div class="relative">
      <component
        :is="multiline ? 'textarea' : 'input'"
        :id="inputId"
        ref="el"
        v-bind="inputAttrs"
        :type="multiline ? undefined : currentType"
        :value="modelValue ?? ''"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="describedBy"
        :class="fieldClass"
        @input="onInput"
      />
      <button
        v-if="hasToggle"
        type="button"
        class="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-r-md text-ink-subtle hover:text-ink focus-ring-inset"
        aria-label="show password"
        :aria-pressed="revealed"
        :aria-controls="inputId"
        @click="revealed = !revealed"
      >
        <Icon :name="revealed ? 'uil:eye-slash' : 'uil:eye'" />
      </button>
    </div>
    <p v-if="error" :id="`${inputId}-error`" class="mt-1 text-meta text-danger-ink">{{ error }}</p>
    <p v-else-if="hint" :id="`${inputId}-hint`" class="mt-1 text-meta text-ink-subtle">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
import type { StyleValue } from 'vue'

const props = defineProps<{
  modelValue?: string | number | null
  variant?: 'filled' | 'underline'
  label?: string
  hint?: string
  error?: string
  id?: string
  type?: string
  passwordToggle?: boolean
  multiline?: boolean
  size?: 'md' | 'lg'
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
defineOptions({ inheritAttrs: false })

const attrs = useAttrs()
const autoId = useId()
const inputId = computed(() => props.id ?? autoId)
const el = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)
const revealed = ref(false)

const inputAttrs = computed(() => {
  const { class: _c, style: _s, ...rest } = attrs
  return rest
})

const hasToggle = computed(() => props.passwordToggle && props.type === 'password' && !props.multiline)
const currentType = computed(() => (hasToggle.value && revealed.value ? 'text' : (props.type ?? 'text')))
const describedBy = computed(() => {
  const own = props.error ? `${inputId.value}-error` : props.hint ? `${inputId.value}-hint` : ''
  // keep a caller's aria-describedby (e.g. PasswordRules) next to the hint/error id
  return [own, attrs['aria-describedby']].filter(Boolean).join(' ') || undefined
})

const fieldClass = computed(() => {
  const base = 'w-full text-body text-ink placeholder:text-ink-faint disabled:cursor-not-allowed disabled:opacity-50'
  if ((props.variant ?? 'filled') === 'underline') {
    return [base, 'border-b bg-transparent py-1 focus-underline', props.error ? 'border-danger' : 'border-line']
  }
  return [
    base,
    'rounded-md border bg-surface-sunken px-3 focus-ring-inset',
    props.multiline ? 'py-2.5 resize-none' : props.size === 'lg' ? 'h-12 md:h-11' : 'h-11 md:h-10',
    hasToggle.value ? 'pr-10' : '',
    props.error ? 'border-danger' : 'border-line',
  ]
})

const onInput = (e: Event) => emit('update:modelValue', (e.target as HTMLInputElement).value)

defineExpose({ focus: () => el.value?.focus(), el })
</script>
