/**
 * Small LRU map with optional time-to-live. `get` refreshes recency; expired entries read as missing.
 * Used for the per-view note cache and the search result cache.
 */
export interface LruEntry<V> {
  value: V
  at: number
}

export const createLru = <V>(options: { max: number; ttlMs?: number; now?: () => number }) => {
  const map = new Map<string, LruEntry<V>>()
  const now = options.now ?? Date.now

  const isExpired = (entry: LruEntry<V>) => options.ttlMs !== undefined && now() - entry.at > options.ttlMs

  const entry = (key: string): LruEntry<V> | undefined => {
    const e = map.get(key)
    if (!e) return undefined
    if (isExpired(e)) {
      map.delete(key)
      return undefined
    }
    map.delete(key)
    map.set(key, e)
    return e
  }

  /** Like entry() but leaves recency alone. */
  const peek = (key: string): LruEntry<V> | undefined => {
    const e = map.get(key)
    if (!e) return undefined
    if (isExpired(e)) {
      map.delete(key)
      return undefined
    }
    return e
  }

  const set = (key: string, value: V, at = now()) => {
    map.delete(key)
    map.set(key, { value, at })
    while (map.size > options.max) map.delete(map.keys().next().value as string)
  }

  return {
    get: (key: string) => entry(key)?.value,
    entry,
    peek,
    set,
    /** Replaces the value without changing its timestamp or recency. */
    update: (key: string, value: V) => {
      const e = map.get(key)
      if (e) e.value = value
    },
    has: (key: string) => !!entry(key),
    delete: (key: string) => map.delete(key),
    clear: () => map.clear(),
    keys: () => [...map.keys()],
    get size() {
      return map.size
    },
  }
}

export type Lru<V> = ReturnType<typeof createLru<V>>
