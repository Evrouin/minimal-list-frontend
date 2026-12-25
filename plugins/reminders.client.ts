import { Capacitor } from '@capacitor/core'
import { watch } from 'vue'
import { getFireTime, isSchedulable, needsAdvance } from '~/utils/reminders'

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
    title: todo.title,
    reminderAt: todo.reminder_at ?? null,
    snoozedUntil: todo.snoozed_until ?? null,
  })

  const snoozeOptions = [
    { label: '15 min', ms: 15 * 60 * 1000 },
    { label: '1 hour', ms: 60 * 60 * 1000 },
    { label: 'tomorrow', ms: null },
  ]

  const snoozeIndex = ref(0)

  const handleSnooze = async (uuid: string, ms: number | null) => {
    const todo = todoStore.todos.find((t) => t.uuid === uuid)
    if (!todo?.reminder_at) return
    const base = new Date(todo.reminder_at)
    const snoozedUntil = ms === null ? new Date(base.getTime() + 86400000).toISOString() : new Date(Date.now() + ms).toISOString()
    // Updating the store lets the poll re-fire after the snooze and clears the overdue state.
    await todoStore.snoozeTodo(uuid, snoozedUntil)
    snoozePrompt.value = null
    snoozeIndex.value = 0
  }

  const cycleSnooze = (uuid: string) => {
    const next = (snoozeIndex.value + 1) % snoozeOptions.length
    snoozeIndex.value = next
    const opt = snoozeOptions[next]!
    handleSnooze(uuid, opt.ms ?? null)
  }

  const handleDone = async (uuid: string) => {
    await todoStore.completeTodo({ uuid })
    snoozePrompt.value = null
    snoozeIndex.value = 0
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
          new Notification(todo.title, {
            body: todo.body.replaceAll(/<[^>]*>/g, '').slice(0, 100) || 'Reminder',
          })
        }
        snoozePrompt.value = promptFor(todo)
      }

      // Recurring: schedule the next occurrence right away; non-recurring stays overdue.
      if (needsAdvance(todo, now)) advance(todo.uuid)
    })
  }

  watch(() => todoStore.todos, check, { deep: true })
  const interval = setInterval(check, 30_000)
  globalThis.addEventListener('beforeunload', () => clearInterval(interval))

  const nuxtApp = useNuxtApp()
  nuxtApp.provide('snoozePrompt', snoozePrompt)
  nuxtApp.provide('snoozeOptions', snoozeOptions)
  nuxtApp.provide('snoozeIndex', snoozeIndex)
  nuxtApp.provide('handleSnooze', handleSnooze)
  nuxtApp.provide('cycleSnooze', cycleSnooze)
  nuxtApp.provide('handleDone', handleDone)
})
