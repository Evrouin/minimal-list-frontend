import { describe, it, expect } from 'vitest'
import { moveKey, needsRemount } from '~/utils/gridOrder'

describe('needsRemount', () => {
  it('keeps the grid for removals, one insertion and content-only changes', () => {
    expect(needsRemount(['a', 'b', 'c'], ['a', 'b', 'c'])).toBe(false)
    expect(needsRemount(['a', 'b', 'c'], ['a', 'c'])).toBe(false)
    expect(needsRemount(['a', 'b'], ['n', 'a', 'b'])).toBe(false)
    expect(needsRemount(['a', 'b'], ['a', 'n', 'b'])).toBe(false)
  })

  it('keeps the grid when a page of notes is appended (infinite scroll)', () => {
    const page1 = Array.from({ length: 20 }, (_, i) => `n${i}`)
    const page2 = Array.from({ length: 20 }, (_, i) => `n${i + 20}`)
    expect(needsRemount(page1, [...page1, ...page2])).toBe(false)
    expect(needsRemount(['a', 'b'], ['x', 'y', 'a', 'b'])).toBe(false)
    expect(needsRemount(['a', 'b'], ['a', 'x', 'y', 'b'])).toBe(false)
  })

  it('remounts when kept items change order or new items land in separate places', () => {
    expect(needsRemount(['a', 'b', 'c'], ['b', 'a', 'c'])).toBe(true)
    expect(needsRemount(['a'], ['x', 'a', 'y'])).toBe(true)
  })

  it('lets an empty grid initialize itself', () => {
    expect(needsRemount([], ['a', 'b'])).toBe(false)
    expect(needsRemount(['a'], [])).toBe(false)
  })
})

describe('moveKey', () => {
  it('moves a key to the dropped index', () => {
    expect(moveKey(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a'])
    expect(moveKey(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b'])
    expect(moveKey(['a', 'b'], 'z', 0)).toEqual(['a', 'b'])
  })
})
