import type { LinkPreview } from '~/types/todo'

const URL_REGEX = /https?:\/\/[^\s<>"')\]]+/g

/**
 * FE-12: previews are shared by every editor and survive reloads within the tab session.
 * Successes are kept 24 h (sessionStorage), failures 1 h (memory), so the same URL is fetched
 * at most once per session even across notes.
 */
const STORAGE_KEY = 'link-previews'
const PREVIEW_TTL_MS = 24 * 60 * 60 * 1000
const FAILURE_TTL_MS = 60 * 60 * 1000

type StoredPreview = { preview: LinkPreview; at: number }

let previewCache: Map<string, StoredPreview> | null = null
const failedAt = new Map<string, number>()
const inFlight = new Map<string, Promise<LinkPreview | null>>()

const loadCache = (): Map<string, StoredPreview> => {
  if (previewCache) return previewCache
  previewCache = new Map()
  try {
    const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(STORAGE_KEY) : null
    const parsed = raw ? (JSON.parse(raw) as Record<string, StoredPreview>) : {}
    const now = Date.now()
    for (const [url, entry] of Object.entries(parsed)) {
      if (entry?.preview && now - entry.at < PREVIEW_TTL_MS) previewCache.set(url, entry)
    }
  } catch {
    /* unreadable storage: start empty */
  }
  return previewCache
}

const persist = () => {
  try {
    if (typeof sessionStorage === 'undefined' || !previewCache) return
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(previewCache)))
  } catch {
    /* quota or private mode: memory cache still works */
  }
}

const cachedPreview = (url: string): LinkPreview | null => {
  const entry = loadCache().get(url)
  if (!entry) return null
  if (Date.now() - entry.at >= PREVIEW_TTL_MS) {
    loadCache().delete(url)
    return null
  }
  return entry.preview
}

const recentlyFailed = (url: string) => {
  const at = failedAt.get(url)
  if (at === undefined) return false
  if (Date.now() - at >= FAILURE_TTL_MS) {
    failedAt.delete(url)
    return false
  }
  return true
}

/** Logout: previews may come from private links. */
export const clearLinkPreviewCache = () => {
  previewCache = new Map()
  failedAt.clear()
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

export const useLinkPreviews = () => {
  const api = useTodoApi()
  const fetching = ref(new Set<string>())

  const extractUrls = (html: string): string[] => {
    const text = html.replaceAll(/<[^>]*>/g, ' ')
    const matches = text.match(URL_REGEX) || []
    return [...new Set(matches)]
  }

  /**
   * Previews available without a request: existing ones whose URL is still in the body, plus
   * cached ones for new URLs. Use this for the save itself.
   */
  const previewsNow = (body: string, existing: LinkPreview[]): LinkPreview[] => {
    const urls = extractUrls(body)
    const kept = existing.filter((p) => urls.includes(p.url))
    const have = new Set(kept.map((p) => p.url))
    for (const url of urls) {
      if (have.has(url)) continue
      const cached = cachedPreview(url)
      if (cached) {
        kept.push(cached)
        have.add(url)
      }
    }
    return kept
  }

  /** URLs in the body that still need a request (not present, not cached, not failed recently). */
  const missingUrls = (body: string, have: LinkPreview[]): string[] => {
    const present = new Set(have.map((p) => p.url))
    return extractUrls(body).filter((u) => !present.has(u) && !cachedPreview(u) && !recentlyFailed(u))
  }

  const fetchOne = (url: string): Promise<LinkPreview | null> => {
    const pending = inFlight.get(url)
    if (pending) return pending
    fetching.value.add(url)
    const promise = api
      .fetchLinkPreview(url)
      .then((preview) => {
        if (!preview?.url) throw new Error('empty preview')
        loadCache().set(url, { preview, at: Date.now() })
        persist()
        return preview
      })
      .catch(() => {
        failedAt.set(url, Date.now())
        return null
      })
      .finally(() => {
        inFlight.delete(url)
        fetching.value.delete(url)
      })
    inFlight.set(url, promise)
    return promise
  }

  /**
   * Full preview list for `body`: previewsNow plus fetched previews for missing URLs.
   * Resolves to null when nothing new was fetched (no PATCH needed).
   */
  const fetchMissing = async (body: string, have: LinkPreview[]): Promise<LinkPreview[] | null> => {
    const urls = missingUrls(body, have)
    if (!urls.length) return null
    const results = await Promise.all(urls.map(fetchOne))
    const fetched = results.filter((p): p is LinkPreview => !!p)
    if (!fetched.length) return null
    return [...have, ...fetched]
  }

  /** Blocking variant kept for callers that need the full list before saving. */
  const fetchPreviews = async (body: string, existing: LinkPreview[]): Promise<LinkPreview[]> => {
    const now = previewsNow(body, existing)
    return (await fetchMissing(body, now)) ?? now
  }

  const isLoading = computed(() => fetching.value.size > 0)

  return { extractUrls, previewsNow, missingUrls, fetchMissing, fetchPreviews, isLoading }
}
