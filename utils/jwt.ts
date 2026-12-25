/** Decodes a JWT payload without verifying the signature. Returns null for malformed tokens. */
export const decodeJwtPayload = (token: string | null | undefined): Record<string, unknown> | null => {
  if (!token || typeof token !== 'string') return null
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const binary = atob(padded)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const payload = JSON.parse(new TextDecoder().decode(bytes))
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : null
  } catch {
    return null
  }
}

/** Returns the `exp` claim in seconds since epoch, or null if missing or malformed. */
export const getJwtExp = (token: string | null | undefined): number | null => {
  const exp = decodeJwtPayload(token)?.exp
  return typeof exp === 'number' && Number.isFinite(exp) ? exp : null
}

/**
 * True when the token is missing, malformed, has no `exp`, or expires within `skewSeconds`.
 * Unknown expiry counts as expired so callers fail closed.
 */
export const isJwtExpired = (token: string | null | undefined, skewSeconds = 0, nowMs = Date.now()): boolean => {
  const exp = getJwtExp(token)
  if (exp === null) return true
  return exp * 1000 <= nowMs + skewSeconds * 1000
}
