import { describe, it, expect, vi, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { timeAgoFrom, useTimeAgo } from '~/composables/useTimeAgo'

afterEach(() => {
  vi.useRealTimers()
})

describe('timeAgoFrom', () => {
  const base = new Date('2026-03-12T12:00:00Z').getTime()
  it('formats past and future offsets', () => {
    expect(timeAgoFrom(new Date(base - 30_000).toISOString(), base)).toBe('30s')
    expect(timeAgoFrom(new Date(base - 3 * 86400_000).toISOString(), base)).toBe('3d')
    expect(timeAgoFrom(new Date(base + 2 * 3600_000).toISOString(), base, true)).toBe('2h')
    expect(timeAgoFrom(undefined, base)).toBe('')
  })
})

describe('useTimeAgo', () => {
  it('shares one clock and one interval across components', () => {
    vi.useFakeTimers()
    const setSpy = vi.spyOn(globalThis, 'setInterval')
    const clearSpy = vi.spyOn(globalThis, 'clearInterval')
    let a: ReturnType<typeof useTimeAgo> | undefined
    let b: ReturnType<typeof useTimeAgo> | undefined
    const A = defineComponent({ setup: () => ((a = useTimeAgo()), () => h('i')) })
    const B = defineComponent({ setup: () => ((b = useTimeAgo()), () => h('i')) })
    const wa = mount(A)
    const wb = mount(B)
    expect(a!.now).toBe(b!.now)
    expect(setSpy).toHaveBeenCalledTimes(1)
    const before = a!.now.value
    vi.advanceTimersByTime(30_000)
    expect(a!.now.value).toBeGreaterThan(before)
    wa.unmount()
    expect(clearSpy).not.toHaveBeenCalled()
    wb.unmount()
    expect(clearSpy).toHaveBeenCalledTimes(1)
  })
})
