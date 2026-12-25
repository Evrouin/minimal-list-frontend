import { describe, it, expect, beforeEach, vi } from 'vitest'
import { computed, ref } from 'vue'

vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
const api = { fetchLinkPreview: vi.fn() }
vi.stubGlobal('useTodoApi', () => api)

const { useLinkPreviews, clearLinkPreviewCache } = await import('~/composables/useLinkPreviews')

const preview = (url: string) => ({ url, title: url, description: '', image: '', domain: 'x.test' })
const body = (...urls: string[]) => `<p>${urls.join(' ')}</p>`

describe('link previews (FE-12)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearLinkPreviewCache()
  })

  it('previewsNow keeps existing previews still in the body and never requests', () => {
    const { previewsNow } = useLinkPreviews()
    const list = previewsNow(body('https://a.test'), [preview('https://a.test'), preview('https://gone.test')])
    expect(list.map((p) => p.url)).toEqual(['https://a.test'])
    expect(api.fetchLinkPreview).not.toHaveBeenCalled()
  })

  it('fetchMissing fetches only new URLs, then every editor reuses the cached preview', async () => {
    api.fetchLinkPreview.mockImplementation(async (url: string) => preview(url))
    const first = useLinkPreviews()
    expect((await first.fetchMissing(body('https://a.test'), []))!.map((p) => p.url)).toEqual(['https://a.test'])

    const second = useLinkPreviews()
    expect(second.previewsNow(body('https://a.test'), []).map((p) => p.url)).toEqual(['https://a.test'])
    expect(await second.fetchMissing(body('https://a.test'), second.previewsNow(body('https://a.test'), []))).toBeNull()
    expect(api.fetchLinkPreview).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem('link-previews')).toContain('https://a.test')
  })

  it('does not refetch a URL that failed recently', async () => {
    api.fetchLinkPreview.mockRejectedValue(new Error('422'))
    const { fetchMissing } = useLinkPreviews()
    expect(await fetchMissing(body('https://bad.test'), [])).toBeNull()
    expect(await fetchMissing(body('https://bad.test'), [])).toBeNull()
    expect(api.fetchLinkPreview).toHaveBeenCalledTimes(1)
  })

  it('shares one request for the same URL in flight', async () => {
    let resolve!: (v: unknown) => void
    api.fetchLinkPreview.mockReturnValue(new Promise((r) => (resolve = r)))
    const { fetchMissing } = useLinkPreviews()
    const a = fetchMissing(body('https://a.test'), [])
    const b = fetchMissing(body('https://a.test'), [])
    resolve(preview('https://a.test'))
    await Promise.all([a, b])
    expect(api.fetchLinkPreview).toHaveBeenCalledTimes(1)
  })
})
