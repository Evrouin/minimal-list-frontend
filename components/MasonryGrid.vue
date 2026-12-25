<script setup lang="ts">
/**
 * MasonryGrid: Muuri-based masonry for note cards.
 *
 * Props: items, keyField?, dragEnabled?
 * Emits: reorder(uuid, newIndex), dragStart, dragEnd
 * Slots: default({ item, index }) one card; header (optional) rendered inside the grid wrapper,
 *   above the cards, so it can read the gutter var: e.g. `<p class="ml-[calc(var(--masonry-gap)/2)]">`.
 * Exposes: containerRef, refreshLayout() (re-measure + relayout after edits, instead of remounting),
 *   reinit(), ready (true after the first layout).
 * CSS var: --masonry-gap on the wrapper (12px in one column, 20px otherwise). Cards have
 *   gap/2 margin, so the outer card edge sits gap/2 inside the wrapper.
 * Columns: from the wrapper width (min card 230px, max 5). Below lg, drag starts from `.drag-handle`.
 */
import { ref, onMounted, onUnmounted, watch, nextTick } from 'vue'
import Muuri, { type Item } from 'muuri'
import type { Todo } from '@/types'

const props = defineProps<{
  items: Todo[]
  keyField?: string
  dragEnabled?: boolean
}>()

const emit = defineEmits<{
  reorder: [uuid: string, newIndex: number]
  dragStart: []
  dragEnd: []
}>()

const wrapperRef = ref<HTMLElement>()
const containerRef = ref<HTMLElement>()
const ready = ref(false)
// Cards fade in only the first time any grid lays out (page load). Remounts after edits or
// filter changes show the cards immediately instead of replaying the fade on every section.
const hasFadedOnce = useState('masonry-faded-once', () => false)
const animateFade = !hasFadedOnce.value
let grid: Muuri | null = null
let resizeObserver: ResizeObserver | null = null
let fadeObserver: IntersectionObserver | null = null
let columnCount = 1

/**
 * Columns come from the grid's own width, not the viewport: as many columns as fit with
 * cards of at least MIN_CARD_WIDTH, capped at MAX_COLUMNS. 230px keeps 4 columns in the
 * 992px container at 1280-1535px (cards stay 228px wide there).
 */
const MIN_CARD_WIDTH = 230
/** Below lg the card drag handle is shown (TodoCard `lg:hidden`) and drag must start from it. */
const LG_QUERY = '(min-width: 1024px)'
const isHandleDrag = () => !(globalThis.matchMedia?.(LG_QUERY).matches ?? true)
const MAX_COLUMNS = 5
const getColumnCount = () => {
  const width = wrapperRef.value?.offsetWidth ?? 0
  if (!width) return 1
  return Math.min(MAX_COLUMNS, Math.max(1, Math.floor((width + 20) / (MIN_CARD_WIDTH + 20))))
}

/** Gutter between cards: 12px in a single column (mobile), 20px otherwise. */
const getGap = () => (columnCount === 1 ? 12 : 20)

const getItemWidth = () => {
  const w = wrapperRef.value?.offsetWidth ?? 300
  return Math.floor(w / columnCount - getGap())
}

const applyItemWidths = () => {
  const w = getItemWidth()
  // Exposed as a CSS var so content inside the wrapper (e.g. the #header slot) can align with the cards
  wrapperRef.value?.style.setProperty('--masonry-gap', `${getGap()}px`)
  containerRef.value?.querySelectorAll<HTMLElement>('.muuri-item').forEach((el) => {
    el.style.width = w + 'px'
  })
}

const refreshLayout = () => {
  if (!grid) return
  grid.refreshItems()
  grid.layout()
}

const initGrid = () => {
  // Keep the grid's height while it rebuilds, so the page doesn't collapse and jump the scroll
  const heldHeight = containerRef.value?.offsetHeight ?? 0
  destroyGrid()
  if (!containerRef.value) return

  columnCount = getColumnCount()

  const items = containerRef.value.querySelectorAll<HTMLElement>('.muuri-item')
  if (items.length === 0) return
  if (heldHeight) containerRef.value.style.minHeight = `${heldHeight}px`

  applyItemWidths()
  // Only re-measure the items whose content actually changed size
  const changed = new Set<HTMLElement>()
  let contentTimer: ReturnType<typeof setTimeout> | null = null
  resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const itemEl = (entry.target as HTMLElement).closest<HTMLElement>('.muuri-item')
      if (itemEl) changed.add(itemEl)
    }
    if (contentTimer) clearTimeout(contentTimer)
    contentTimer = setTimeout(() => {
      if (!grid) return changed.clear()
      const items = grid.getItems([...changed])
      changed.clear()
      if (!items.length) return
      grid.refreshItems(items)
      grid.layout()
    }, 50)
  })

  const reduceMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

  grid = new Muuri(containerRef.value, {
    items: '.muuri-item',
    layoutDuration: reduceMotion ? 0 : 200,
    layoutEasing: 'ease',
    dragRelease: { duration: reduceMotion ? 0 : 200, easing: 'ease', useDragContainer: true },
    dragEnabled: props.dragEnabled ?? false,
    dragSort: () => (grid ? [grid] : []),
    dragStartPredicate: { delay: 0, distance: 10 },
    dragHandle: isHandleDrag() ? '.drag-handle' : undefined,
    dragAutoScroll: {
      targets: [{ element: globalThis as unknown as Window, priority: 0 }],
      sortDuringScroll: true,
      smoothStop: true,
    },
    dragSortHeuristics: { sortInterval: 70 },
    layout: { fillGaps: false, horizontal: false, rounding: true },
    showDuration: 0,
    hideDuration: 0,
    dragPlaceholder: {
      enabled: true,
      createElement: (item: Item) => {
        const el = document.createElement('div')
        const height = item.getElement()?.offsetHeight ?? 0
        el.style.cssText = `width:100%;height:${height}px;border-radius:var(--radius-md);border:1.5px dashed color-mix(in srgb, var(--color-ink) 25%, transparent);background:color-mix(in srgb, var(--color-ink) 4%, transparent);`
        return el
      },
    },
  })

  grid.on('layoutEnd', () => {
    ready.value = true
    hasFadedOnce.value = true
    if (containerRef.value) containerRef.value.style.minHeight = ''
  })

  grid.on('dragStart', () => emit('dragStart'))
  grid.on('dragEnd', (item: Item) => {
    emit('dragEnd')
    const el = item.getElement() as HTMLElement
    const uuid = el.dataset.uuid
    if (!uuid || !grid) return
    const newIndex = grid.getItems().indexOf(item)
    if (newIndex >= 0) emit('reorder', uuid, newIndex)
  })

  containerRef.value.querySelectorAll('.muuri-item').forEach((el) => {
    const content = el.querySelector('.muuri-item-content')
    if (content) resizeObserver!.observe(content)
    el.querySelectorAll('img').forEach((img) => {
      if (!img.complete) img.addEventListener('load', refreshLayout, { once: true })
    })
  })

  if (!animateFade) return
  fadeObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          ;(e.target as HTMLElement).classList.add('muuri-item-visible')
          fadeObserver?.unobserve(e.target)
        }
      })
    },
    { threshold: 0.05 },
  )
  containerRef.value.querySelectorAll('.muuri-item').forEach((el) => fadeObserver!.observe(el))
}

const destroyGrid = () => {
  resizeObserver?.disconnect()
  resizeObserver = null
  fadeObserver?.disconnect()
  fadeObserver = null
  if (grid) {
    grid.destroy()
    grid = null
  }
  // Clear Muuri's inline styles so fresh init works cleanly. Muuri's destroy() also strips the
  // `muuri-item` class that initGrid selects on, so restore it on every direct child.
  Array.from(containerRef.value?.children ?? []).forEach((child) => {
    const el = child as HTMLElement
    el.classList.add('muuri-item')
    el.style.transform = ''
    el.style.position = ''
    el.style.left = ''
    el.style.top = ''
    el.style.display = ''
  })
  if (containerRef.value) {
    containerRef.value.style.height = ''
  }
}

let resizeTimer: ReturnType<typeof setTimeout> | null = null
let wrapperObserver: ResizeObserver | null = null
let lastWrapperWidth = 0
let lgMedia: MediaQueryList | null = null
// Muuri reads dragHandle only at init, so crossing the lg breakpoint needs a fresh grid
const onDragModeChange = () => {
  if (grid) initGrid()
}
const onResize = () => {
  if (resizeTimer) clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => {
    const newCount = getColumnCount()
    columnCount = newCount
    applyItemWidths()
    if (grid) {
      refreshLayout()
    } else {
      initGrid()
    }
  }, 150)
}
onMounted(() => {
  columnCount = getColumnCount()
  lastWrapperWidth = wrapperRef.value?.offsetWidth ?? 0
  wrapperObserver = new ResizeObserver((entries) => {
    const width = entries[0]?.contentRect.width ?? 0
    if (Math.abs(width - lastWrapperWidth) < 1) return
    lastWrapperWidth = width
    onResize()
  })
  if (wrapperRef.value) wrapperObserver.observe(wrapperRef.value)
  lgMedia = globalThis.matchMedia?.(LG_QUERY) ?? null
  lgMedia?.addEventListener('change', onDragModeChange)
  nextTick(() => nextTick(() => initGrid()))
})

onUnmounted(() => {
  wrapperObserver?.disconnect()
  wrapperObserver = null
  lgMedia?.removeEventListener('change', onDragModeChange)
  lgMedia = null
  if (resizeTimer) clearTimeout(resizeTimer)
  destroyGrid()
})

const uiStore = useUiStore()
watch(
  () => uiStore.sidebarOpen,
  (open) => {
    if (grid && props.dragEnabled) {
      ;(grid as unknown as { _settings: { dragEnabled: boolean } })._settings.dragEnabled = !open
    }
  },
)

watch(
  () => props.items.length,
  (len, oldLen) => {
    if (!len) {
      destroyGrid()
      return
    }
    const prevLen = oldLen ?? 0

    if (prevLen === 0) {
      nextTick(() => nextTick(() => initGrid()))
      return
    }

    if (len <= prevLen) {
      nextTick(() => {
        if (!grid || !containerRef.value) {
          initGrid()
          return
        }
        const liveEls = new Set(containerRef.value.querySelectorAll(':scope > .muuri-item'))
        const stale = grid.getItems().filter((i: Item) => !liveEls.has(i.getElement()!))
        if (stale.length >= (grid.getItems().length || 1)) {
          initGrid()
        } else {
          if (stale.length) grid.remove(stale, { removeElements: false })
          refreshLayout()
        }
      })
      return
    }

    nextTick(() => {
      if (!grid || !containerRef.value) {
        initGrid()
        return
      }

      const firstMuuriEl = grid.getItems()[0]?.getElement()
      if (firstMuuriEl && !containerRef.value.contains(firstMuuriEl)) {
        initGrid()
        return
      }

      columnCount = getColumnCount()
      const w = getItemWidth()
      const currentEls = new Set(grid.getItems().map((i: Item) => i.getElement()!))
      const domEls = Array.from(containerRef.value.querySelectorAll(':scope > .muuri-item')) as HTMLElement[]
      const newEls = domEls.filter((el) => !currentEls.has(el))

      if (newEls.length > 0) {
        newEls.forEach((el) => {
          el.style.width = w + 'px'
        })
        const firstNewIdx = newEls[0] ? domEls.indexOf(newEls[0]) : -1
        // A page appended at the end (infinite scroll) is placed instantly: existing cards don't
        // move, and the new ones never flash at the top-left before their first layout.
        const appended = firstNewIdx === domEls.length - newEls.length
        grid.add(newEls, { index: firstNewIdx, layout: appended ? 'instant' : false })
        newEls.forEach((el) => {
          const content = el.querySelector('.muuri-item-content')
          if (content) resizeObserver?.observe(content)
          fadeObserver?.observe(el)
          el.querySelectorAll('img').forEach((img) => {
            if (!img.complete) img.addEventListener('load', refreshLayout, { once: true })
          })
        })
        if (!appended) requestAnimationFrame(refreshLayout)
      }
    })
  },
  { flush: 'post' },
)

defineExpose({ containerRef, refreshLayout, reinit: initGrid, ready })
</script>

<template>
  <div ref="wrapperRef" class="masonry" :style="{ visibility: ready ? 'visible' : 'hidden' }">
    <slot name="header" />
    <div ref="containerRef" class="muuri-grid" :class="animateFade && 'muuri-fade'">
      <div
        v-for="(item, idx) in items"
        :key="(keyField && String((item as unknown as Record<string, unknown>)[keyField])) || idx"
        :data-uuid="keyField ? (item as unknown as Record<string, unknown>)?.[keyField] : undefined"
        class="muuri-item"
      >
        <div class="muuri-item-content">
          <slot :item="item" :index="idx" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.masonry {
  --masonry-gap: 20px;
}
.muuri-grid {
  position: relative;
}
.muuri-item {
  position: absolute;
  margin: calc(var(--masonry-gap, 20px) / 2);
  z-index: auto;
}
.muuri-fade > .muuri-item {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .muuri-fade > .muuri-item {
    animation: none;
    opacity: 1;
  }
}
.muuri-fade > .muuri-item.muuri-item-visible {
  animation: muuri-fade-in 0.5s ease forwards;
}
@keyframes muuri-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
.muuri-item.muuri-item-dragging {
  z-index: 3;
}
.muuri-item.muuri-item-releasing {
  z-index: 2;
}
.muuri-item-content {
  position: relative;
}
</style>
