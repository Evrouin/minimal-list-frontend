import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

/**
 * Tracks whether a max-height-clamped element overflows (scrollHeight > clientHeight),
 * so the caller can add a fade mask only when content is actually cut.
 * All instances share one ResizeObserver.
 */
const callbacks = new WeakMap<Element, () => void>()
let observer: ResizeObserver | null = null
const getObserver = () => {
  if (!observer && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver((entries) => {
      for (const entry of entries) callbacks.get(entry.target)?.()
    })
  }
  return observer
}

export const useClampOverflow = (el: Ref<HTMLElement | null | undefined>) => {
  const overflows = ref(false)
  const measure = () => {
    const node = el.value
    overflows.value = !!node && node.scrollHeight > node.clientHeight + 1
  }

  watch(
    el,
    (node, prev) => {
      if (prev) {
        getObserver()?.unobserve(prev)
        callbacks.delete(prev)
      }
      if (node) {
        callbacks.set(node, measure)
        getObserver()?.observe(node)
        measure()
      } else {
        overflows.value = false
      }
    },
    { flush: 'post' },
  )

  onBeforeUnmount(() => {
    if (el.value) {
      getObserver()?.unobserve(el.value)
      callbacks.delete(el.value)
    }
  })

  return { overflows, measure }
}
