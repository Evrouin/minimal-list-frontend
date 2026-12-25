import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import '../vue-globals'
import ReminderPicker from '~/components/ReminderPicker.vue'
import ModalOverlay from '~/components/ModalOverlay.vue'
import AppButton from '~/components/AppButton.vue'
import AppSpinner from '~/components/AppSpinner.vue'
import { formatReminderTime } from '~/utils/reminderTime'

vi.stubGlobal('formatReminderTime', formatReminderTime)
vi.stubGlobal('useTimeAgo', () => ({ now: { value: Date.now() } }))

const Icon = defineComponent({ props: { name: String }, setup: (p) => () => h('i', { 'data-icon': p.name }) })
const global = { components: { Icon, ModalOverlay, AppButton, AppSpinner }, stubs: { teleport: true } }

const presetLabels = (w: ReturnType<typeof mount>) => w.findAll('li button').map((b) => b.find('span').text())

describe('ReminderPicker', () => {
  afterEach(() => vi.useRealTimers())

  it('offers later today only while 18:00 is ahead, and skips monday when it is tomorrow', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 10, 12, 0)) // tuesday noon
    const w = mount(ReminderPicker, { props: { open: true, hideTrigger: true }, global })
    await nextTick()
    expect(presetLabels(w)).toEqual(['later today', 'tomorrow', 'next monday', 'pick date & time'])
    w.unmount()

    vi.setSystemTime(new Date(2026, 2, 15, 19, 0)) // sunday evening
    const w2 = mount(ReminderPicker, { props: { open: true, hideTrigger: true }, global })
    await nextTick()
    expect(presetLabels(w2)).toEqual(['tomorrow', 'pick date & time'])
  })

  it('sets the model from a preset and closes', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 10, 12, 0))
    const w = mount(ReminderPicker, { props: { 'open': true, 'hideTrigger': true, 'modelValue': null, 'onUpdate:modelValue': vi.fn(), 'onUpdate:open': vi.fn() }, global })
    await nextTick()
    await w.findAll('li button')[1]!.trigger('click')
    const iso = (w.emitted('update:modelValue')![0]![0]) as string
    expect(new Date(iso).getTime()).toBe(new Date(2026, 2, 11, 9, 0).getTime())
    expect(w.emitted('update:open')![0]).toEqual([false])
  })

  it('shows the calendar only after "pick date & time" and emits pick in snooze mode', async () => {
    const w = mount(ReminderPicker, { props: { open: true, hideTrigger: true, snooze: true }, global })
    await nextTick()
    expect(w.find('input[aria-label="hour"]').exists()).toBe(false)
    expect(w.text()).not.toContain('repeat')
    await w.findAll('li button').at(-1)!.trigger('click')
    expect(w.find('input[aria-label="hour"]').exists()).toBe(true)
    await w.findAll('button').find((b) => b.text() === 'snooze')!.trigger('click')
    expect(w.emitted('pick')).toHaveLength(1)
  })

  it('labels the trigger with the chosen time', () => {
    const w = mount(ReminderPicker, { props: { modelValue: new Date(Date.now() + 3 * 86400000).toISOString() }, global })
    const trigger = w.find('[data-reminder-trigger]')
    expect(trigger.text()).toMatch(/\d/)
    expect(trigger.attributes('aria-label')).toContain('reminder ')
  })
})
