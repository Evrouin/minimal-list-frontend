import { getCurrentInstance, onMounted, onUnmounted, ref } from 'vue'

/**
 * Relative time helpers with one shared clock.
 *
 * `now` is a single module-level ref ticking every 30s while at least one mounted component
 * uses it (ref-counted), instead of one interval per card.
 */
const TICK_MS = 30000
const now = ref(Date.now())
let users = 0
let timer: ReturnType<typeof setInterval> | null = null

const acquire = () => {
  users++
  if (timer) return
  now.value = Date.now()
  timer = setInterval(() => {
    now.value = Date.now()
  }, TICK_MS)
}

const release = () => {
  users = Math.max(0, users - 1)
  if (users === 0 && timer) {
    clearInterval(timer)
    timer = null
  }
}

export const timeAgoFrom = (date: string | undefined, nowMs: number, future = false) => {
  if (!date) return ''
  const diff = future ? new Date(date).getTime() - nowMs : nowMs - new Date(date).getTime()
  const seconds = Math.max(0, Math.floor(diff / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d`
  const weeks = Math.floor(days / 7)
  if (weeks < 4) return `${weeks}w`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months}mo`
  return `${Math.floor(days / 365)}y`
}

export const useTimeAgo = () => {
  // The clock is paused while nobody uses it, so catch up before the first render
  if (!timer) now.value = Date.now()
  if (getCurrentInstance()) {
    onMounted(acquire)
    onUnmounted(release)
  }

  const timeAgo = (date: string | undefined, future = false) => timeAgoFrom(date, now.value, future)

  return { now, timeAgo }
}
