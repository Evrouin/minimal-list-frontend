import { Capacitor } from '@capacitor/core'
import type { Todo } from '~/types'
import { getFireTime, isRecurring, isSchedulable, needsAdvance } from '~/utils/reminders'

const uuidToInt = (uuid: string) => {
  let hash = 0
  for (let i = 0; i < uuid.length; i++) {
    hash = Math.trunc((hash << 5) - hash + (uuid.codePointAt(i) ?? 0))
  }
  return Math.abs(hash)
}

const ACTION_TYPE_ID = 'REMINDER_ACTIONS'

/** Advances a recurring reminder on the server and returns the updated note, or null when nothing was advanced. */
export type AdvanceFn = (todo: Todo) => Promise<Todo | null>

/** The next fire time when it is still ahead, otherwise null (nothing to schedule). */
const upcomingFireAt = (todo: Todo, now = Date.now()): Date | null => {
  if (!isSchedulable(todo)) return null
  const at = getFireTime(todo, now)
  return at !== null && at > now ? new Date(at) : null
}

const toNotification = (todo: Todo, at: Date) => ({
  id: uuidToInt(todo.uuid),
  title: todo.title || 'Reminder',
  body: (todo.body ?? '').replaceAll(/<[^>]*>/g, '').slice(0, 100) || 'Reminder',
  schedule: { at },
  actionTypeId: ACTION_TYPE_ID,
  extra: { uuid: todo.uuid },
})

export const useReminders = () => {
  const api = useTodoApi()

  const registerActionTypes = async () => {
    if (!Capacitor.isNativePlatform()) return
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: ACTION_TYPE_ID,
          actions: [
            { id: 'snooze', title: 'Snooze 15m' },
            { id: 'done', title: 'Done', destructive: false },
          ],
        },
      ],
    })
  }

  /** Finds the note behind a notification: the store copy first, then the server (it may live in another folder). */
  const resolveTodo = async (notification: { id: number; extra?: { uuid?: string } }): Promise<Todo | null> => {
    const todoStore = useTodoStore()
    const uuid = notification.extra?.uuid
    const local = uuid ? todoStore.todos.find((t) => t.uuid === uuid) : todoStore.todos.find((t) => uuidToInt(t.uuid) === notification.id)
    if (local) return local
    if (!uuid) return null
    try {
      const res = await api.fetchTodo(uuid)
      return res?.data?.uuid ? res.data : null
    } catch {
      return null
    }
  }

  const listenActions = async () => {
    if (!Capacitor.isNativePlatform()) return
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const todoStore = useTodoStore()
    const router = useRouter()

    // Only fires while the app is in the foreground. Background fires are picked up by syncAll on app open.
    await LocalNotifications.addListener('localNotificationReceived', async (notification) => {
      const todo = await resolveTodo(notification)
      if (!todo || !isRecurring(todo)) return
      if (needsAdvance(todo)) await todoStore.advanceReminder(todo)
      else await schedule(todo) // a snooze fired before the next occurrence: schedule that occurrence
    })

    await LocalNotifications.addListener('localNotificationActionPerformed', async (event) => {
      const todo = await resolveTodo(event.notification)
      if (!todo) return

      if (event.actionId === 'done') {
        // Completing stops the recurrence instead of advancing it.
        await todoStore.completeTodo(todo).catch(() => {})
      } else if (event.actionId === 'snooze') {
        const snoozedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString()
        await api.snoozeNote(todo.uuid, snoozedUntil)
        await schedule({ ...todo, snoozed_until: snoozedUntil })
      } else {
        // Default tap: the occurrence was seen, so move a recurring reminder on, then open the note.
        if (needsAdvance(todo)) await todoStore.advanceReminder(todo)
        await router.push({ path: '/', query: { folder: 'reminders', open: todo.uuid } })
      }
    })
  }

  const schedule = async (todo: Todo) => {
    if (!Capacitor.isNativePlatform()) return
    const at = upcomingFireAt(todo)
    if (!at) return
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    await LocalNotifications.requestPermissions()
    await LocalNotifications.schedule({ notifications: [toNotification(todo, at)] })
  }

  const cancel = async (todoUuid: string) => {
    if (Capacitor.isNativePlatform()) {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      await LocalNotifications.cancel({ notifications: [{ id: uuidToInt(todoUuid) }] })
    }
  }

  /**
   * Schedules notifications for `todos`.
   * - `full`: `todos` is every reminder the user has, so all other pending notifications are cancelled.
   *   Otherwise only pending notifications of the given notes are touched (the list is one folder).
   * - `advance`: recurring reminders whose occurrence has passed are advanced first.
   * Delivered notifications are left alone; only pending ones are cancelled.
   */
  const syncAll = async (todos: Todo[], options: { full?: boolean; advance?: AdvanceFn } = {}) => {
    if (!Capacitor.isNativePlatform()) return
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    await LocalNotifications.requestPermissions()

    const current: Todo[] = []
    for (const todo of todos) {
      if (options.advance && needsAdvance(todo)) {
        const advanced = await options.advance(todo).catch(() => null)
        current.push(advanced ?? todo)
      } else {
        current.push(todo)
      }
    }

    const now = Date.now()
    const upcoming = current.map((todo) => ({ todo, at: upcomingFireAt(todo, now) }))
    const pending = (await LocalNotifications.getPending()).notifications
    const keep = new Set(upcoming.filter((u) => u.at).map((u) => uuidToInt(u.todo.uuid)))
    const listed = new Set(current.map((t) => uuidToInt(t.uuid)))
    const stale = pending.filter((n) => !keep.has(n.id) && (options.full || listed.has(n.id)))
    if (stale.length) await LocalNotifications.cancel({ notifications: stale.map((n) => ({ id: n.id })) })

    const notifications = upcoming.filter((u) => u.at).map((u) => toNotification(u.todo, u.at!))
    if (notifications.length) await LocalNotifications.schedule({ notifications })
  }

  /** Full sync from every reminder on the server (the store only holds the open folder). */
  const syncFromServer = async (advance?: AdvanceFn) => {
    if (!Capacitor.isNativePlatform()) return
    const all: Todo[] = []
    let res = await api.fetchTodos('has_reminder=true')
    all.push(...(res?.data ?? []))
    for (let page = 0; res?.next && page < 10; page++) {
      const next = new URL(res.next)
      res = await api.fetchTodos(undefined, next.pathname + next.search)
      all.push(...(res?.data ?? []))
    }
    await syncAll(all, { full: true, advance })
  }

  return { schedule, cancel, syncAll, syncFromServer, registerActionTypes, listenActions }
}
