<!--
  ModalOverlay: the only full-screen overlay. Teleports to <body>, fades, centers its slot on a scrim.

  Props
    show: boolean             visible or not
    labelledby?: string       id of the visible heading inside the panel (sets aria-labelledby)
    label?: string            aria-label when there is no visible heading
    describedby?: string      id of the descriptive text (aria-describedby)
    role?: 'dialog' | 'alertdialog'   default 'dialog'
    raised?: boolean          stack above another open modal (z-modal-raised instead of z-modal)
    backdropClass?: string    replaces the scrim class (default 'bg-scrim'); e.g. 'bg-black/80' for image viewers
    closeOnEsc?: boolean      default true; Esc emits `close`
  Emits
    close                     Esc pressed (the caller decides what closing means)
  Behavior
    - role/aria-modal on the overlay element; extra attrs (class, @click.self, tabindex, …) land there too.
    - On open: focus moves to the first [autofocus] element inside, or to the overlay itself, unless the
      content already took focus. Tab / Shift+Tab are trapped inside. On close, focus returns to the
      element that was focused before opening.
    - Registers itself with useModalStack (the snooze prompt hides while any modal is open).
-->
<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="show"
        ref="root"
        :role="role"
        aria-modal="true"
        :aria-labelledby="labelledby"
        :aria-label="label"
        :aria-describedby="describedby"
        tabindex="-1"
        class="fixed inset-0 flex items-center justify-center outline-none"
        :class="[raised ? 'z-modal-raised' : 'z-modal', backdropClass ?? 'bg-scrim']"
        v-bind="$attrs"
        @keydown="onKeydown"
      >
        <slot />
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    show: boolean
    labelledby?: string
    label?: string
    describedby?: string
    role?: 'dialog' | 'alertdialog'
    raised?: boolean
    backdropClass?: string
    closeOnEsc?: boolean
  }>(),
  { labelledby: undefined, label: undefined, describedby: undefined, role: 'dialog', backdropClass: undefined, closeOnEsc: true },
)
const emit = defineEmits<{ close: [] }>()
defineOptions({ inheritAttrs: false })

const root = ref<HTMLElement | null>(null)
let restoreTo: HTMLElement | null = null

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"]),[contenteditable="true"]'

const focusables = () =>
  root.value ? Array.from(root.value.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement) : []

const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && props.closeOnEsc) {
    e.stopPropagation()
    emit('close')
    return
  }
  if (e.key !== 'Tab' || !root.value) return
  const items = focusables()
  if (!items.length) {
    e.preventDefault()
    root.value.focus()
    return
  }
  const first = items[0]!
  const last = items[items.length - 1]!
  const active = document.activeElement as HTMLElement | null
  if (e.shiftKey && (active === first || active === root.value || !root.value.contains(active))) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && (active === last || !root.value.contains(active))) {
    e.preventDefault()
    first.focus()
  }
}

watch(
  () => props.show,
  async (open, wasOpen) => {
    if (open && !wasOpen) {
      restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
      await nextTick()
      if (!root.value || root.value.contains(document.activeElement)) return
      const auto = root.value.querySelector<HTMLElement>('[autofocus]')
      ;(auto ?? root.value).focus({ preventScroll: true })
    } else if (!open && wasOpen) {
      const el = restoreTo
      restoreTo = null
      if (el && el.isConnected && !document.querySelector('[aria-modal="true"]')?.contains(document.activeElement)) el.focus({ preventScroll: true })
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (props.show && restoreTo?.isConnected) restoreTo.focus({ preventScroll: true })
})

useModalOpen(() => props.show)
</script>
