import { Capacitor } from '@capacitor/core'
import { watch } from 'vue'
import { getFireTime, isSchedulable, needsAdvance, SNOOZE_OPTIONS, snoozeUntil, type SnoozeOption } from '~/utils/reminders'

type SnoozePrompt = { uuid: string; title: string; reminderAt: string | null; snoozedUntil: string | null }

export default defineNuxtPlugin(() => {
  // Android: register action types and listen for actions on app init
  if (Capacitor.isNativePlatform()) {
    const { registerActionTypes, listenActions } = useReminders()
    registerActionTypes()
    listenActions()
    return
  }

  if ('Notification' in globalThis && Notification.permission === 'default') {
    Notification.requestPermission()
  }

  const todoStore = useTodoStore()
  // uuid -> the fire time that was last shown, so each fire time notifies once
  const firedAt = new Map<string, number>()
  // notes whose reminder we are moving ourselves; their changes must not dismiss the prompt
  const advancing = new Set<string>()

  const snoozePrompt = ref<SnoozePrompt | null>(null)

  const promptFor = (todo: { uuid: string; title: string; reminder_at?: string | null; snoozed_until?: string | null }): SnoozePrompt => ({
    uuid: todo.uuid,
    title: todo.title || 'reminder',
    reminderAt: todo.reminder_at ?? null,
    snoozedUntil: todo.snoozed_until ?? null,
  })

  /** Snoozes with exactly the option the user clicked, or until a picked time (ISO string). */
  const handleSnooze = async (uuid: string, option: SnoozeOption | { at: string }) => {
    const todo = todoStore.todos.find((t) => t.uuid === uuid)
    if (typeof option === 'object' && !(new Date(option.at).getTime() > Date.now())) return
    const snoozedUntil = typeof option === 'object' ? option.at : snoozeUntil(option, Date.now(), todo?.reminder_at)
    // Updating the store lets the poll re-fire after the snooze and clears the overdue state.
    await todoStore.snoozeTodo(uuid, snoozedUntil)
    snoozePrompt.value = null
  }

  const handleDone = async (uuid: string) => {
    await todoStore.completeTodo({ uuid })
    snoozePrompt.value = null
  }

  /** Moves a recurring reminder to its next occurrence while keeping the prompt for the one that just fired. */
  const advance = async (uuid: string) => {
    const todo = todoStore.todos.find((t) => t.uuid === uuid)
    if (!todo || advancing.has(uuid)) return
    advancing.add(uuid)
    try {
      const next = await todoStore.advanceReminder(todo)
      if (next && snoozePrompt.value?.uuid === uuid) snoozePrompt.value = promptFor(next)
    } finally {
      advancing.delete(uuid)
    }
  }

  const check = () => {
    if (localStorage.getItem('notificationsEnabled') === 'false') return
    const now = Date.now()
    todoStore.todos.forEach((todo) => {
      const fireAt = getFireTime(todo, now)
      const prompt = snoozePrompt.value

      // Dismiss the prompt when the note is done with, or the user moved its reminder to the future.
      if (prompt?.uuid === todo.uuid && !advancing.has(todo.uuid)) {
        const changed = (todo.reminder_at ?? null) !== prompt.reminderAt || (todo.snoozed_until ?? null) !== prompt.snoozedUntil
        if (!isSchedulable(todo) || (changed && fireAt !== null && fireAt > now)) snoozePrompt.value = null
      }

      if (fireAt === null || fireAt > now || !isSchedulable(todo)) return

      if (firedAt.get(todo.uuid) !== fireAt) {
        firedAt.set(todo.uuid, fireAt)
        if ('Notification' in globalThis && Notification.permission === 'granted') {
          new Notification(todo.title || 'reminder', {
            body: todo.body.replaceAll(/<[^>]*>/g, '').slice(0, 100) || 'Reminder',
          })
        }
        snoozePrompt.value = promptFor(todo)
      }

      // Recurring: schedule the next occurrence right away; non-recurring stays overdue.
      if (needsAdvance(todo, now)) advance(todo.uuid)
    })
  }

  todoStore.onReminderDismissed((uuid) => {
    if (snoozePrompt.value?.uuid === uuid) snoozePrompt.value = null
  })

  watch(() => todoStore.todos, check, { deep: true })

  // FE-22: poll only while the tab is visible; check at once when it comes back.
  let interval: ReturnType<typeof setInterval> | null = null
  const startPolling = () => {
    if (interval) return
    interval = setInterval(check, 30_000)
  }
  const stopPolling = () => {
    if (interval) clearInterval(interval)
    interval = null
  }
  if (document.visibilityState !== 'hidden') startPolling()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      stopPolling()
    } else {
      check()
      startPolling()
    }
  })
  globalThis.addEventListener('beforeunload', stopPolling)

  const nuxtApp = useNuxtApp()
  nuxtApp.provide('snoozePrompt', snoozePrompt)
  nuxtApp.provide('snoozeOptions', SNOOZE_OPTIONS)
  nuxtApp.provide('handleSnooze', handleSnooze)
  nuxtApp.provide('handleDone', handleDone)
})
