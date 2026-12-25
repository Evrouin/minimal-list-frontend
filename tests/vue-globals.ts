// Auto-imports used by components and composables under test (Nuxt normally injects them).
import { vi } from 'vitest'
import * as vue from 'vue'

for (const name of ['ref', 'computed', 'watch', 'nextTick', 'onMounted', 'onBeforeUnmount', 'useAttrs', 'useId', 'resolveComponent'] as const) {
  vi.stubGlobal(name, vue[name])
}
const state = new Map<string, vue.Ref>()
vi.stubGlobal('useState', <T>(key: string, init: () => T) => {
  if (!state.has(key)) state.set(key, vue.ref(init()))
  return state.get(key) as vue.Ref<T>
})

const modalStack = await import('~/composables/useModalStack')
vi.stubGlobal('useModalOpen', modalStack.useModalOpen)
vi.stubGlobal('useModalStack', modalStack.useModalStack)
