/** FE-18: importKey is done once per key, not on every request. */
const keyCache = new Map<string, Promise<CryptoKey>>()

const hmacKey = (key: string): Promise<CryptoKey> => {
  let cached = keyCache.get(key)
  if (!cached) {
    cached = crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    // A failed import is not cached, so the next request tries again.
    cached.catch(() => keyCache.delete(key))
    keyCache.set(key, cached)
  }
  return cached
}

export const signRequest = async (method: string, url: string, body: string, key: string): Promise<{ signature: string; timestamp: string }> => {
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const message = `${timestamp}.${method.toUpperCase()}.${url.split('?')[0]}.${body}`
  const encoder = new TextEncoder()
  const cryptoKey = await hmacKey(key)
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message))
  const signature = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return { signature, timestamp }
}
