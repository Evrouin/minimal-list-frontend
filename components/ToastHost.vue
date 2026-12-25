<!--
  ToastHost: renders global toasts (useUndoToast) and the web snooze prompt (plugins/reminders.client.ts).
  Mounted once in app.vue, so every page shows them.

  - Undo toasts stay UNDO_WINDOW_MS (5s); the timer pauses while a toast is hovered or focused.
  - Info toasts are announced politely (aria-live); error toasts use role="alert".
  - Snooze prompt: mobile = full-width two-row card; desktop = one line capped at min(90vw, 40rem).
    It hides while any modal is open (useModalStack) and comes back when they close.
  - Publishes `--toast-offset` on :root: height of the visible stack + 12px gap (0px when empty).
    Fixed bottom UI (FABs) should use `bottom-[calc(1.5rem+var(--toast-offset,0px))]`.
-->
<script setup lang="ts">
import type { Ref } from 'vue'
import type { SnoozeOption } from '~/utils/reminders'

const { toasts, undo, pause, resume } = useUndoToast()
const { anyOpen } = useModalStack()

const nuxtApp = useNuxtApp() as unknown as {
  $snoozePrompt?: Ref<{ uuid: string; title: string } | null>
  $snoozeOptions?: { key: SnoozeOption; label: string }[]
  $handleSnooze?: (uuid: string, option: SnoozeOption | { at: string }) => Promise<void>
  $handleDone?: (uuid: string) => Promise<void>
}
const prompt = computed(() => nuxtApp.$snoozePrompt?.value ?? null)
const snoozeOptions = computed(() => nuxtApp.$snoozeOptions ?? [])
const pickerOpen = ref(false)
const showPrompt = computed(() => !!prompt.value && !anyOpen.value)

const snooze = (option: SnoozeOption | { at: string }) => {
  if (prompt.value) nuxtApp.$handleSnooze?.(prompt.value.uuid, option)
}
const done = () => {
  if (prompt.value) nuxtApp.$handleDone?.(prompt.value.uuid)
}
const openNote = () => {
  if (!prompt.value) return
  navigateTo({ path: '/', query: { folder: 'reminders', open: prompt.value.uuid } })
}

watch(prompt, (p) => {
  if (!p) pickerOpen.value = false
})

// --toast-offset for fixed bottom UI
const stack = ref<HTMLElement | null>(null)
let observer: ResizeObserver | null = null
const publish = () => {
  const h = stack.value?.offsetHeight ?? 0
  document.documentElement.style.setProperty('--toast-offset', h > 0 ? `${h + 12}px` : '0px')
}
onMounted(() => {
  observer = new ResizeObserver(publish)
  if (stack.value) observer.observe(stack.value)
  publish()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  document.documentElement.style.removeProperty('--toast-offset')
})

const chip =
  'inline-flex h-8 cursor-pointer items-center justify-center rounded-md px-2 text-ink-muted lowercase transition-colors duration-fast hover:bg-ink/10 hover:text-ink focus-ring sm:h-auto sm:px-1 sm:hover:bg-transparent'
</script>

<template>
  <div
    ref="stack"
    class="pointer-events-none fixed inset-x-3 bottom-3 z-toast flex flex-col items-stretch gap-2 sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 sm:items-center"
  >
    <div class="flex flex-col items-stretch gap-2 sm:items-center" aria-live="polite" aria-relevant="additions">
      <TransitionGroup name="toast">
        <div
          v-for="toast in toasts"
          :key="toast.id"
          :role="toast.kind === 'error' ? 'alert' : undefined"
          class="pointer-events-auto flex items-center justify-between gap-3 rounded-lg bg-surface-raised px-4 py-2.5 text-body text-ink shadow-lg ring-1 ring-line sm:justify-start sm:whitespace-nowrap"
          @mouseenter="pause(toast.id)"
          @mouseleave="resume(toast.id)"
          @focusin="pause(toast.id)"
          @focusout="resume(toast.id)"
        >
          <span class="lowercase" :class="toast.kind === 'error' ? 'text-danger-ink' : ''">{{ toast.message }}</span>
          <button
            v-if="toast.undoable"
            type="button"
            class="-my-1 shrink-0 cursor-pointer rounded-sm px-1 py-1 text-accent-ink lowercase hover:underline focus-ring"
            @click="undo(toast.id)"
          >
            undo
          </button>
        </div>
      </TransitionGroup>
    </div>

    <!-- Web snooze prompt (BR-11) -->
    <Transition name="toast">
      <div
        v-if="showPrompt && prompt"
        role="status"
        class="pointer-events-auto flex flex-col gap-2 rounded-lg bg-surface-raised p-3 text-body text-ink shadow-lg ring-1 ring-line sm:max-w-[min(90vw,40rem)] sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-2.5"
      >
        <button
          type="button"
          class="flex min-w-0 cursor-pointer items-baseline gap-1 rounded-sm text-left lowercase focus-ring sm:shrink"
          @click="openNote"
        >
          <span class="truncate">{{ prompt.title }}</span>
          <span class="shrink-0 text-ink-subtle">· due now</span>
        </button>
        <div class="flex items-center justify-between gap-1 sm:shrink-0 sm:justify-start sm:gap-2">
          <div class="flex items-center gap-1 sm:gap-2">
            <span class="hidden text-ink-subtle lowercase sm:inline">snooze</span>
            <button v-for="opt in snoozeOptions" :key="opt.key" type="button" :class="chip" @click="snooze(opt.key)">
              {{ opt.label }}
            </button>
            <button type="button" :class="chip" @click="pickerOpen = true">pick…</button>
          </div>
          <AppButton variant="primary" size="sm" class="sm:hidden" @click="done">done</AppButton>
          <button
            type="button"
            class="hidden cursor-pointer rounded-sm px-1 text-accent-ink lowercase hover:underline focus-ring sm:inline-flex"
            @click="done"
          >
            done
          </button>
        </div>
      </div>
    </Transition>
  </div>
  <ReminderPicker v-if="prompt && pickerOpen" v-model:open="pickerOpen" snooze hide-trigger @pick="(at: string) => snooze({ at })" />
</template>
