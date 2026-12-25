const searchQuery = ref('')
const searchOpen = ref(false)
const isSearching = ref(false)
const includeArchived = ref(false)
let debounceTimer: ReturnType<typeof setTimeout> | null = null

/** FE-10: wait for a pause in typing, and skip queries too short to be useful. */
export const SEARCH_DEBOUNCE_MS = 400
export const SEARCH_MIN_LENGTH = 3

export const useSearch = () => {
  const todoStore = useTodoStore()

  const runSearch = (query: string) => {
    isSearching.value = true
    todoStore.searchTodos(query, { includeArchived: includeArchived.value })
  }

  const onInput = (query: string) => {
    searchQuery.value = query
    if (debounceTimer) clearTimeout(debounceTimer)
    if (query.trim().length < SEARCH_MIN_LENGTH) {
      if (isSearching.value) {
        isSearching.value = false
        todoStore.restoreFromSearch()
      }
      return
    }
    debounceTimer = setTimeout(() => runSearch(query), SEARCH_DEBOUNCE_MS)
  }

  // Re-runs the current search right away so the toggle feels immediate.
  const toggleIncludeArchived = () => {
    includeArchived.value = !includeArchived.value
    if (searchQuery.value.trim().length < SEARCH_MIN_LENGTH) return
    if (debounceTimer) clearTimeout(debounceTimer)
    runSearch(searchQuery.value)
  }

  const refresh = () => {
    if (isSearching.value && searchQuery.value.trim().length >= SEARCH_MIN_LENGTH) runSearch(searchQuery.value)
  }

  const open = () => {
    searchOpen.value = true
  }

  const exitSearch = () => {
    searchQuery.value = ''
    searchOpen.value = false
    includeArchived.value = false
    if (debounceTimer) clearTimeout(debounceTimer)
    if (isSearching.value) {
      isSearching.value = false
      todoStore.restoreFromSearch()
    }
  }

  return {
    searchQuery: readonly(searchQuery),
    searchOpen: readonly(searchOpen),
    isSearching: readonly(isSearching),
    includeArchived: readonly(includeArchived),
    onInput,
    open,
    exitSearch,
    toggleIncludeArchived,
    refresh,
  }
}
