import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, onUnmounted, nextTick } from 'vue'
import '../vue-globals'
import AppButton from '~/components/AppButton.vue'
import AppSpinner from '~/components/AppSpinner.vue'
import AuthStatus from '~/components/AuthStatus.vue'
import AuthInboxNotice from '~/components/AuthInboxNotice.vue'
import AuthBanner from '~/components/AuthBanner.vue'
import PasswordRules from '~/components/PasswordRules.vue'

vi.stubGlobal('onUnmounted', onUnmounted)

const Icon = defineComponent({ props: { name: String }, setup: (p) => () => h('i', { 'data-icon': p.name }) })
const NuxtLink = defineComponent({ props: { to: [String, Object] }, setup: (p, { slots }) => () => h('a', { href: p.to }, slots.default?.()) })
const global = { components: { Icon, NuxtLink, AppSpinner, AppButton } }

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(navigateTo).mockClear()
})

describe('AuthStatus', () => {
  it('shows a spinner with the loading text', () => {
    const w = mount(AuthStatus, { props: { state: 'loading', loadingText: 'verifying your email…' }, global })
    expect(w.text()).toContain('verifying your email…')
    expect(w.find('a').exists()).toBe(false)
  })

  it('announces errors and offers the action', () => {
    const w = mount(AuthStatus, {
      props: { state: 'error', loadingText: '', message: 'this link is invalid.', action: { label: 'continue to log in', to: '/auth/login' } },
      global,
    })
    expect(w.find('[role="alert"]').text()).toBe('this link is invalid.')
    expect(w.find('a').attributes('href')).toBe('/auth/login')
  })

  it('redirects after success when asked to', async () => {
    vi.useFakeTimers()
    const w = mount(AuthStatus, { props: { state: 'loading', loadingText: '…', redirectTo: '/auth/login' }, global })
    await w.setProps({ state: 'success', message: 'done.' })
    vi.advanceTimersByTime(2000)
    expect(navigateTo).toHaveBeenCalledWith('/auth/login')
  })
})

describe('AuthInboxNotice', () => {
  it('starts with a cooldown, then resends and emits back', async () => {
    vi.useFakeTimers()
    const resend = vi.fn().mockResolvedValue({})
    const w = mount(AuthInboxNotice, { props: { email: 'a@b.co', resend }, global })
    expect(w.text()).toContain('a@b.co')
    const button = w.findAll('button')[0]!
    expect(button.attributes('disabled')).toBeDefined()
    vi.advanceTimersByTime(60_000)
    await nextTick()
    await button.trigger('click')
    await flushPromises()
    expect(resend).toHaveBeenCalledOnce()
    expect(w.text()).toContain('sent again')
    await w.findAll('button')[1]!.trigger('click')
    expect(w.emitted('back')).toHaveLength(1)
  })
})

describe('AuthBanner', () => {
  it('uses alert for danger and status for success', () => {
    expect(mount(AuthBanner, { slots: { default: 'x' }, global }).attributes('role')).toBe('alert')
    expect(mount(AuthBanner, { props: { tone: 'success' }, slots: { default: 'x' }, global }).attributes('role')).toBe('status')
  })
})

describe('PasswordRules', () => {
  it('marks met rules', () => {
    const w = mount(PasswordRules, { props: { password: 'abc1' }, global })
    expect(w.findAll('li').map((li) => li.attributes('data-met'))).toEqual(['false', 'true', 'true', 'false'])
  })
})

describe('primitive additions for auth forms', () => {
  it('AppInput size lg and a merged aria-describedby', async () => {
    const AppInput = (await import('~/components/AppInput.vue')).default
    const w = mount(AppInput, { props: { id: 'p', size: 'lg', hint: 'h' }, attrs: { 'aria-describedby': 'rules' }, global })
    const input = w.find('input')
    expect(input.classes()).toContain('h-12')
    expect(input.attributes('aria-describedby')).toBe('p-hint rules')
  })

  it('AppButton outline variant', () => {
    const w = mount(AppButton, { props: { variant: 'outline', size: 'lg' }, slots: { default: 'google' }, global })
    expect(w.classes()).toContain('bg-transparent')
    expect(w.classes()).toContain('h-12')
  })
})
