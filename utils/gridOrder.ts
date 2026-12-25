/**
 * Whether a Muuri grid must be remounted to show `next` after it laid out `prev` (lists of item keys).
 *
 * MasonryGrid handles removals and a single insertion in place (refreshLayout). It cannot move
 * existing items or place several new items at different positions, so those need a remount.
 * An empty side means the grid initializes itself.
 */
export const needsRemount = (prev: readonly string[], next: readonly string[]): boolean => {
  if (!prev.length || !next.length) return false
  const prevSet = new Set(prev)
  const nextSet = new Set(next)
  const keptPrev = prev.filter((k) => nextSet.has(k))
  const keptNext = next.filter((k) => prevSet.has(k))
  if (keptPrev.some((k, i) => keptNext[i] !== k)) return true
  return next.filter((k) => !prevSet.has(k)).length > 1
}

/** `order` with `key` moved to `index` (the order Muuri shows after a drag). */
export const moveKey = (order: readonly string[], key: string, index: number): string[] => {
  const out = order.filter((k) => k !== key)
  if (out.length === order.length) return [...order]
  out.splice(Math.max(0, Math.min(index, out.length)), 0, key)
  return out
}
