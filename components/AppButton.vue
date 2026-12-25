<!--
  AppButton: shared button / link-button.

  Props
    variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'link'   default 'secondary'
      primary    solid brand slate (#4f6082) with white text. One per screen (log in, save, done).
      secondary  sunken fill + line border (cancel next to a primary, neutral actions)
      outline    transparent with a line border (an alternative to the primary: continue with google)
      ghost      no fill, muted text, fill on hover (toolbars, header actions)
      danger     red tint (delete forever, empty trash, delete account). Name it by its action.
      link       inline text link look, no padding
    size?: 'sm' | 'md' | 'lg'   md = 40px tall (44px on touch), sm = 32px, lg = 44px (48px below md and on touch,
                                auth forms, matches AppInput size lg). Default 'md'.
    icon?: boolean         square icon-only button. REQUIRES aria-label (dev warning if missing).
    block?: boolean        full width
    loading?: boolean      shows AppSpinner, sets aria-busy, disables the button
    loadingText?: string   label while loading (default: the slot content stays)
    disabled?: boolean
    type?: 'button' | 'submit' | 'reset'   default 'button'
    to?: RouteLocationRaw  renders a NuxtLink instead of a <button>
  Slots
    default                label and/or <Icon>
  Other attrs (aria-*, title, @click) pass through to the element.
-->
<template>
  <component
    :is="to ? linkComponent : 'button'"
    :to="to"
    :type="to ? undefined : (type ?? 'button')"
    :disabled="to ? undefined : isDisabled"
    :aria-disabled="to && isDisabled ? 'true' : undefined"
    :aria-busy="loading ? 'true' : undefined"
    :class="classes"
  >
    <AppSpinner v-if="loading" decorative />
    <template v-if="loading && loadingText">{{ loadingText }}</template>
    <slot v-else-if="!(loading && icon)" />
  </component>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

const props = defineProps<{
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'link'
  size?: 'sm' | 'md' | 'lg'
  icon?: boolean
  block?: boolean
  loading?: boolean
  loadingText?: string
  disabled?: boolean
  type?: 'button' | 'submit' | 'reset'
  to?: RouteLocationRaw
}>()

const linkComponent = resolveComponent('NuxtLink')
const attrs = useAttrs()
if (import.meta.dev && props.icon && !attrs['aria-label'] && !attrs['aria-labelledby']) {
  console.warn('[AppButton] icon buttons need an aria-label')
}

const isDisabled = computed(() => props.disabled || props.loading)

const variants = {
  primary: 'bg-brand text-[#fff] hover:brightness-110',
  secondary: 'border border-line bg-surface-sunken text-ink hover:bg-surface-hover',
  outline: 'border border-line bg-transparent text-ink hover:bg-ink/5',
  ghost: 'text-ink-muted hover:bg-ink/10 hover:text-ink',
  danger: 'bg-danger/20 text-danger-ink hover:bg-danger/30',
  link: 'text-ink-subtle underline-offset-2 hover:text-ink hover:underline',
} as const

const classes = computed(() => {
  const variant = props.variant ?? 'secondary'
  const size = props.size ?? 'md'
  const out = [
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 lowercase whitespace-nowrap transition-[color,background-color,border-color,filter] duration-fast focus-ring',
    'disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
    variants[variant],
  ]
  if (variant === 'link') {
    out.push(size === 'sm' ? 'text-meta' : 'text-body', 'rounded-sm')
  } else {
    out.push('rounded-md')
    if (props.icon) out.push(size === 'sm' ? 'size-8 text-sm' : 'size-10 text-base pointer-coarse:size-11')
    else if (size === 'lg') out.push('h-12 px-4 text-body md:h-11 md:pointer-coarse:h-12')
    else out.push(size === 'sm' ? 'h-8 px-3 text-meta' : 'h-10 px-4 text-body pointer-coarse:h-11')
  }
  if (props.block) out.push('w-full')
  return out
})
</script>
