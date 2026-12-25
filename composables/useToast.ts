/**
 * Global toasts, rendered by <ToastHost> in app.vue (every page).
 *
 *   show(message, onCommit, onUndo)        undoable action: commits after UNDO_WINDOW_MS unless undone
 *   notify(message, duration?, kind?)      info ('info', aria-live polite) or error ('error', role=alert)
 *   pause(id) / resume(id)                 ToastHost pauses the timer while the toast is hovered or focused
 *   undo(id), dismiss(id, commit?), flushAll()   flushAll commits everything pending (logout, navigation)
 */
export const UNDO_WINDOW_MS = 5000

export type ToastKind = 'info' | 'error'

interface Toast {
  id: number
  message: string
  kind: ToastKind
  timer: ReturnType<typeof setTimeout> | null
  remaining: number
  startedAt: number
  onUndo: () => void
  onCommit: () => void
  undoable: boolean
}

let nextId = 0
const pendingCommits: Promise<void>[] = []

export function useUndoToast() {
  const toasts = useState<Toast[]>('toasts', () => [])

  const find = (id: number) => toasts.value.find((t) => t.id === id)

  const start = (toast: Toast) => {
    toast.startedAt = Date.now()
    toast.timer = setTimeout(() => dismiss(toast.id, toast.undoable), toast.remaining)
  }

  const push = (toast: Omit<Toast, 'id' | 'timer' | 'startedAt'>) => {
    const t: Toast = { ...toast, id: nextId++, timer: null, startedAt: 0 }
    start(t)
    toasts.value.push(t)
    return t.id
  }

  const show = (message: string, onCommit: () => void, onUndo: () => void) =>
    push({ message, kind: 'info', remaining: UNDO_WINDOW_MS, onUndo, onCommit, undoable: true })

  // Informational toast without an undo action (errors, confirmations).
  const notify = (message: string, duration = 3000, kind: ToastKind = 'info') =>
    push({ message, kind, remaining: duration, onUndo: () => {}, onCommit: () => {}, undoable: false })

  const pause = (id: number) => {
    const toast = find(id)
    if (!toast?.timer) return
    clearTimeout(toast.timer)
    toast.timer = null
    toast.remaining = Math.max(0, toast.remaining - (Date.now() - toast.startedAt))
  }

  const resume = (id: number) => {
    const toast = find(id)
    if (!toast || toast.timer) return
    start(toast)
  }

  const undo = (id: number) => {
    const toast = find(id)
    if (!toast) return
    if (toast.timer) clearTimeout(toast.timer)
    toast.onUndo()
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  const dismiss = (id: number, commit = false) => {
    const toast = find(id)
    if (!toast) return
    if (toast.timer) clearTimeout(toast.timer)
    if (commit) {
      const p = Promise.resolve(toast.onCommit()).finally(() => {
        const i = pendingCommits.indexOf(p)
        if (i !== -1) pendingCommits.splice(i, 1)
      })
      pendingCommits.push(p)
    }
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  const flushAll = async () => {
    const all = [...toasts.value]
    const pending = [...pendingCommits]
    const promises = all.map((t) => {
      if (t.timer) clearTimeout(t.timer)
      return Promise.resolve(t.onCommit())
    })
    toasts.value = []
    await Promise.all([...promises, ...pending])
  }

  return { toasts, show, notify, pause, resume, undo, dismiss, flushAll }
}
