/**
 * Infinite scroll with a sentinel element.
 *
 * `onLoad` runs when the sentinel comes within `margin` px of the viewport (so the next page is
 * fetched about a screen before the user reaches the end), and again after each load while the
 * sentinel is still within range (a short page that doesn't fill the screen).
 *
 *   const sentinel = ref<HTMLElement>()
 *   useInfiniteScroll(sentinel, () => store.loadMore(), { enabled: () => store.hasMore, busy: () => store.loadingMore })
 */
import { onMounted, onUnmounted, watch, nextTick, type Ref } from 'vue'

type Options = {
  /** Whether more pages exist. */
  enabled: () => boolean
  /** True while a page is loading. */
  busy: () => boolean
  /** Distance below the viewport at which loading starts. */
  margin?: number
}

export const useInfiniteScroll = (sentinel: Ref<HTMLElement | undefined | null>, onLoad: () => unknown, options: Options) => {
  const margin = options.margin ?? 1200
  let observer: IntersectionObserver | null = null

  const inRange = () => {
    const el = sentinel.value
    if (!el) return false
    return el.getBoundingClientRect().top <= window.innerHeight + margin
  }

  const maybeLoad = () => {
    if (!options.enabled() || options.busy()) return
    if (inRange()) onLoad()
  }

  const observe = (el: HTMLElement | undefined | null) => {
    observer?.disconnect()
    if (!el || typeof IntersectionObserver === 'undefined') return
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) maybeLoad()
      },
      { rootMargin: `0px 0px ${margin}px 0px` },
    )
    observer.observe(el)
  }

  onMounted(() => observe(sentinel.value))
  watch(sentinel, (el) => observe(el))
  // After a page lands (or more pages become available) check again: the observer only fires on
  // changes, and a sentinel that stays in range would otherwise never trigger the next page.
  watch(
    () => [options.busy(), options.enabled()] as const,
    ([busy]) => {
      if (!busy) nextTick(() => requestAnimationFrame(maybeLoad))
    },
  )
  onUnmounted(() => {
    observer?.disconnect()
    observer = null
  })

  return { check: maybeLoad }
}
