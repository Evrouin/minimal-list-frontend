import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readonly, ref } from 'vue'

vi.stubGlobal('ref', ref)
vi.stubGlobal('readonly', readonly)

const mockStore = { searchTodos: vi.fn(), restoreFromSearch: vi.fn() }
vi.stubGlobal('useTodoStore', () => mockStore)

const { useSearch } = await import('~/composables/useSearch')

describe('useSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })
  afterEach(() => {
    useSearch().exitSearch()
    vi.useRealTimers()
  })

  it('debounces and searches without archived notes by default', () => {
    const search = useSearch()
    search.onInput('mi')
    search.onInput('milk')
    vi.advanceTimersByTime(399)
    expect(mockStore.searchTodos).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(mockStore.searchTodos).toHaveBeenCalledTimes(1)
    expect(mockStore.searchTodos).toHaveBeenCalledWith('milk', { includeArchived: false })
  })

  it('re-runs the current search immediately when include archived is toggled', () => {
    const search = useSearch()
    search.onInput('milk')
    vi.advanceTimersByTime(400)
    search.toggleIncludeArchived()
    expect(search.includeArchived.value).toBe(true)
    expect(mockStore.searchTodos).toHaveBeenLastCalledWith('milk', { includeArchived: true })
  })

  it('does not search on toggle with a short query, and resets the toggle on exit', () => {
    const search = useSearch()
    search.toggleIncludeArchived()
    expect(mockStore.searchTodos).not.toHaveBeenCalled()
    search.exitSearch()
    expect(search.includeArchived.value).toBe(false)
  })

  it('slow typing (350 ms per key) sends one search for the final query', () => {
    const search = useSearch()
    let q = ''
    for (const ch of 'groceries') {
      q += ch
      search.onInput(q)
      vi.advanceTimersByTime(350)
    }
    vi.advanceTimersByTime(400)
    expect(mockStore.searchTodos).toHaveBeenCalledTimes(1)
    expect(mockStore.searchTodos).toHaveBeenCalledWith('groceries', { includeArchived: false })
  })

  it('needs at least 3 characters', () => {
    const search = useSearch()
    search.onInput('ab')
    vi.advanceTimersByTime(1000)
    expect(mockStore.searchTodos).not.toHaveBeenCalled()
    search.onInput('abc')
    vi.advanceTimersByTime(400)
    expect(mockStore.searchTodos).toHaveBeenCalledWith('abc', { includeArchived: false })
  })
})
