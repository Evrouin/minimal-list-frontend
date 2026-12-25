import { describe, it, expect } from 'vitest'
import { createLru } from '~/utils/lru'

describe('createLru', () => {
  it('evicts the least recently used entry', () => {
    const lru = createLru<number>({ max: 2 })
    lru.set('a', 1)
    lru.set('b', 2)
    lru.get('a')
    lru.set('c', 3)
    expect(lru.keys()).toEqual(['a', 'c'])
  })

  it('expires entries after the ttl', () => {
    let now = 0
    const lru = createLru<number>({ max: 5, ttlMs: 100, now: () => now })
    lru.set('a', 1)
    now = 100
    expect(lru.get('a')).toBe(1)
    now = 101
    expect(lru.get('a')).toBeUndefined()
    expect(lru.size).toBe(0)
  })

  it('update keeps the timestamp', () => {
    let now = 0
    const lru = createLru<number>({ max: 5, ttlMs: 100, now: () => now })
    lru.set('a', 1)
    now = 50
    lru.update('a', 2)
    expect(lru.entry('a')).toEqual({ value: 2, at: 0 })
  })
})
