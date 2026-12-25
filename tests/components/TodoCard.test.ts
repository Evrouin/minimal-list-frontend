import { describe, it, expect, vi, beforeAll } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import '../vue-globals'
import type { Todo } from '~/types'
import { useTimeAgo } from '~/composables/useTimeAgo'
import { useClampOverflow } from '~/composables/useClampOverflow'

vi.stubGlobal('useTimeAgo', useTimeAgo)
vi.stubGlobal('useClampOverflow', useClampOverflow)
vi.stubGlobal('useMediaFallback', () => ({ onImageError: vi.fn() }))
vi.stubGlobal('useRuntimeConfig', () => ({ public: { cdnUrl: '', cdnFallbackUrl: '' } }))

let TodoCard: typeof import('~/components/TodoCard.vue').default
let AudioPlayer: typeof import('~/components/AudioPlayer.vue').default
let LinkPreviewCard: typeof import('~/components/LinkPreviewCard.vue').default
beforeAll(async () => {
  TodoCard = (await import('~/components/TodoCard.vue')).default
  AudioPlayer = (await import('~/components/AudioPlayer.vue')).default
  LinkPreviewCard = (await import('~/components/LinkPreviewCard.vue')).default
})

const Icon = defineComponent({ props: { name: String }, setup: (p) => () => h('i', { 'data-icon': p.name }) })
const Stub = defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) })
const global = {
  components: { Icon },
  stubs: { ModalOverlay: Stub, LinkPreviewCard: true, AudioPlayer: true, ColorPicker: true, ReminderPicker: true, LazyTiptapEditor: true },
}

const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString()
const makeTodo = (over: Partial<Todo> = {}): Todo =>
  ({
    uuid: 'u1',
    title: 'Trip to Kyoto',
    body: '<p>Check JR pass</p>',
    color: 'default',
    pinned: false,
    completed: false,
    deleted: false,
    is_archived: false,
    created_at: iso(-60_000),
    updated_at: iso(-3 * 86400_000 - 3600_000),
    ...over,
  }) as Todo

const base = { pinned: false, selected: false, showCheckbox: false, multiSelectMode: false }
const mountCard = (todo: Todo, props: Record<string, unknown> = {}) => mount(TodoCard, { props: { ...base, todo, ...props }, global })

describe('TodoCard', () => {
  it('keeps user casing and drops the created-time footer on plain notes', () => {
    const w = mountCard(makeTodo())
    expect(w.text()).toContain('Trip to Kyoto')
    expect(w.text()).toContain('Check JR pass')
    expect(w.html()).not.toContain('lowercase')
    expect(w.text()).not.toMatch(/\b1m\b/)
  })

  it('is keyboard reachable and emits click on Enter and Space', async () => {
    const w = mountCard(makeTodo())
    const root = w.find('.todo-card')
    expect(root.attributes('tabindex')).toBe('0')
    expect(root.attributes('role')).toBe('article')
    expect(root.attributes('aria-label')).toBe('Trip to Kyoto')
    await root.trigger('keydown', { key: 'Enter' })
    await root.trigger('keydown', { key: ' ' })
    expect(w.emitted('click')).toHaveLength(2)
  })

  it('names every toolbar action and emits its event', async () => {
    const w = mountCard(makeTodo(), { pinned: true })
    const pin = w.find('button[aria-label="unpin"]')
    expect(pin.attributes('aria-pressed')).toBe('true')
    await w.find('button[aria-label="move to trash"]').trigger('click')
    await w.find('button[aria-label="archive"]').trigger('click')
    expect(w.emitted('request-delete')).toHaveLength(1)
    expect(w.emitted('request-archive')).toHaveLength(1)
    expect(w.emitted('click')).toBeUndefined()
  })

  it('shows an absolute reminder time and marks it overdue only when due', () => {
    const due = mountCard(makeTodo({ reminder_at: iso(-2 * 3600_000) }))
    expect(due.text()).toMatch(/overdue · /)
    expect(due.find('.todo-card').classes()).toContain('ring-danger/40')

    const soon = mountCard(makeTodo({ reminder_at: iso(30 * 60_000) }))
    expect(soon.text()).toMatch(/in \d+m/)
    expect(soon.text()).not.toContain('overdue')
  })

  it('does not call a snoozed or completed reminder overdue', () => {
    const snoozed = mountCard(makeTodo({ reminder_at: iso(-3600_000), snoozed_until: iso(2 * 3600_000) }))
    expect(snoozed.text()).toContain('snoozed · ')
    expect(snoozed.text()).not.toContain('overdue')

    const done = mountCard(makeTodo({ reminder_at: iso(-3600_000), completed: true }))
    expect(done.text()).not.toContain('overdue')
    expect(done.find('.todo-card').classes()).toContain('opacity-70')
  })

  it('shows deleted time only when asked', () => {
    const trashed = makeTodo({ deleted: true })
    expect(mountCard(trashed).text()).not.toContain('deleted')
    expect(mountCard(trashed, { showStatusTime: true }).text()).toContain('deleted 3d ago')
    expect(mountCard(trashed).find('button[aria-label="delete forever"]').exists()).toBe(true)
  })

  it('shows folder and archived chips in cross-folder views', () => {
    const w = mountCard(makeTodo({ is_archived: true }), { crossFolder: true, folderName: 'Work' })
    expect(w.text()).toContain('Work')
    expect(w.text()).toContain('archived')
  })

  it('hides the drag handle in multi-select and honours showHandle', () => {
    expect(mountCard(makeTodo(), { draggable: true }).find('.drag-handle').exists()).toBe(true)
    expect(mountCard(makeTodo(), { draggable: true, multiSelectMode: true }).find('.drag-handle').exists()).toBe(false)
    expect(mountCard(makeTodo(), { draggable: true, showHandle: false }).find('.drag-handle').exists()).toBe(false)
    expect(mountCard(makeTodo(), { showHandle: true }).find('.drag-handle').exists()).toBe(true)
  })

  it('renders an accessible selection checkbox when shown', async () => {
    const w = mountCard(makeTodo(), { showCheckbox: true, selected: true })
    const cb = w.find('[role="checkbox"]')
    expect(cb.attributes('aria-checked')).toBe('true')
    expect(cb.attributes('aria-label')).toBe('select Trip to Kyoto')
    await cb.trigger('click')
    expect(w.emitted('toggle-select')).toHaveLength(1)
    expect(w.find('.todo-card').classes()).toContain('ring-accent')
  })

  it('keeps an always-visible complete button on task cards', async () => {
    const w = mountCard(makeTodo(), { isTaskFolder: true })
    const btns = w.findAll('button[aria-label="mark as complete"]')
    expect(btns).toHaveLength(1)
    expect(btns[0]!.classes()).toContain('size-8')
    await btns[0]!.trigger('click')
    expect(w.emitted('toggle-completion')).toHaveLength(1)
  })
})

describe('AudioPlayer', () => {
  it('labels play and exposes a seek slider', () => {
    const w = mount(AudioPlayer, { props: { src: 'a.mp3' }, global: { components: { Icon } } })
    expect(w.find('button[aria-label="play"]').exists()).toBe(true)
    const slider = w.find('[role="slider"]')
    expect(slider.attributes('aria-label')).toBe('seek')
    expect(slider.attributes('tabindex')).toBe('0')
    expect(slider.attributes('aria-valuenow')).toBe('0')
  })
})

describe('LinkPreviewCard', () => {
  const preview = { url: 'https://example.com', domain: 'example.com', title: 'Example', description: '', image: '' }
  it('has no remove button unless removable', async () => {
    const plain = mount(LinkPreviewCard, { props: { preview }, global: { components: { Icon } } })
    expect(plain.find('button').exists()).toBe(false)
    const removable = mount(LinkPreviewCard, { props: { preview, removable: true }, global: { components: { Icon } } })
    expect(removable.find('a button').exists()).toBe(false)
    await removable.find('button[aria-label="remove link preview"]').trigger('click')
    expect(removable.emitted('remove')).toHaveLength(1)
  })
})
