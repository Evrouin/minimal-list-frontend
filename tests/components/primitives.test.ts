import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import '../vue-globals'
import AppButton from '~/components/AppButton.vue'
import AppInput from '~/components/AppInput.vue'
import AppSpinner from '~/components/AppSpinner.vue'
import ModalOverlay from '~/components/ModalOverlay.vue'
import ConfirmDialog from '~/components/ConfirmDialog.vue'
import ToggleSwitch from '~/components/ToggleSwitch.vue'
import { useModalStack } from '~/composables/useModalStack'

const Icon = defineComponent({ props: { name: String }, setup: (p) => () => h('i', { 'data-icon': p.name }) })
const NuxtLink = defineComponent({ setup: (_, { slots }) => () => h('a', slots.default?.()) })
const global = { components: { Icon, NuxtLink, AppSpinner, AppButton, ModalOverlay }, stubs: { teleport: true } }

describe('AppButton', () => {
  it('defaults to a secondary type=button', () => {
    const w = mount(AppButton, { slots: { default: 'save' }, global })
    expect(w.attributes('type')).toBe('button')
    expect(w.classes()).toContain('bg-surface-sunken')
  })

  it('shows loading text and disables while loading', () => {
    const w = mount(AppButton, { props: { loading: true, loadingText: 'saving…', variant: 'primary' }, slots: { default: 'save' }, global })
    expect(w.attributes('disabled')).toBeDefined()
    expect(w.attributes('aria-busy')).toBe('true')
    expect(w.text()).toBe('saving…')
  })
})

describe('AppInput', () => {
  it('links the label and passes native attrs to the input', () => {
    const w = mount(AppInput, { props: { label: 'email', id: 'e', modelValue: '' }, attrs: { autocomplete: 'email', inputmode: 'email', name: 'email', class: 'mt-4' }, global })
    expect(w.find('label').attributes('for')).toBe('e')
    const input = w.find('input')
    expect(input.attributes('autocomplete')).toBe('email')
    expect(input.attributes('inputmode')).toBe('email')
    expect(input.attributes('name')).toBe('email')
    expect(input.classes()).not.toContain('mt-4')
    expect(w.classes()).toContain('mt-4')
  })

  it('toggles password visibility with a tabbable, labelled button', async () => {
    const w = mount(AppInput, { props: { type: 'password', passwordToggle: true, modelValue: 'x' }, global })
    const btn = w.find('button')
    expect(btn.attributes('aria-label')).toBe('show password')
    expect(btn.attributes('tabindex')).toBeUndefined()
    expect(btn.attributes('aria-pressed')).toBe('false')
    await btn.trigger('click')
    expect(w.find('input').attributes('type')).toBe('text')
    expect(btn.attributes('aria-pressed')).toBe('true')
  })

  it('describes errors and marks the field invalid', () => {
    const w = mount(AppInput, { props: { id: 'p', error: 'too short', modelValue: '' }, global })
    expect(w.find('input').attributes('aria-invalid')).toBe('true')
    expect(w.find('input').attributes('aria-describedby')).toBe('p-error')
  })
})

describe('ModalOverlay', () => {
  it('is a labelled modal dialog that closes on escape and registers in the modal stack', async () => {
    const w = mount(ModalOverlay, { props: { show: true, labelledby: 't' }, slots: { default: '<h2 id="t">x</h2><button>a</button>' }, global, attachTo: document.body })
    await nextTick()
    const root = w.find('[role="dialog"]')
    expect(root.attributes('aria-modal')).toBe('true')
    expect(root.attributes('aria-labelledby')).toBe('t')
    expect(useModalStack().anyOpen.value).toBe(true)
    await root.trigger('keydown', { key: 'Escape' })
    expect(w.emitted('close')).toHaveLength(1)
    await w.setProps({ show: false })
    expect(useModalStack().anyOpen.value).toBe(false)
    w.unmount()
  })
})

describe('ConfirmDialog', () => {
  it('is an alertdialog with a per-action loading label', () => {
    const w = mount(ConfirmDialog, { props: { modelValue: true, confirmText: 'empty trash', loading: true }, global })
    expect(w.find('[role="alertdialog"]').exists()).toBe(true)
    expect(w.text()).toContain('empty trash…')
    expect(w.text()).not.toContain('deleting')
  })

  it('uses the primary style for the default tone', () => {
    const w = mount(ConfirmDialog, { props: { modelValue: true, confirmText: 'archive', tone: 'default' }, global })
    const confirm = w.findAll('button').at(-1)!
    expect(confirm.classes()).toContain('bg-brand')
  })
})

describe('ToggleSwitch', () => {
  it('exposes switch semantics', async () => {
    const w = mount(ToggleSwitch, { props: { modelValue: false } })
    expect(w.attributes('role')).toBe('switch')
    expect(w.attributes('aria-checked')).toBe('false')
    await w.trigger('click')
    expect(w.emitted('update:modelValue')?.[0]).toEqual([true])
  })
})
