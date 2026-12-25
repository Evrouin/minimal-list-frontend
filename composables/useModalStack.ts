/**
 * Tracks how many modal surfaces are open, so global UI (the snooze prompt) can hide under them.
 *
 *   const { anyOpen } = useModalStack()       // read
 *   useModalOpen(() => isOpen.value)          // register a hand-rolled overlay (ModalOverlay does this itself)
 */
const openIds = ref(new Set<number>())
let nextId = 0

export const useModalStack = () => {
  const anyOpen = computed(() => openIds.value.size > 0)
  return { anyOpen }
}

export const useModalOpen = (source: () => boolean) => {
  const id = nextId++
  const set = (open: boolean) => {
    const next = new Set(openIds.value)
    if (open) next.add(id)
    else next.delete(id)
    openIds.value = next
  }
  watch(source, (open) => set(!!open), { immediate: true })
  onBeforeUnmount(() => set(false))
}
