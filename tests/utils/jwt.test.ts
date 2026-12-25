import { describe, it, expect } from 'vitest'
import { decodeJwtPayload, getJwtExp, isJwtExpired } from '~/utils/jwt'

const b64url = (obj: unknown) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(obj))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
const makeJwt = (payload: unknown) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.signature`

describe('jwt helpers', () => {
  it('decodes a base64url payload without padding', () => {
    const token = makeJwt({ exp: 1700000000, user_id: 'abc', name: 'ü?>' })
    expect(decodeJwtPayload(token)).toEqual({ exp: 1700000000, user_id: 'abc', name: 'ü?>' })
  })

  it('returns null for malformed tokens', () => {
    expect(decodeJwtPayload(undefined)).toBeNull()
    expect(decodeJwtPayload('')).toBeNull()
    expect(decodeJwtPayload('not-a-jwt')).toBeNull()
    expect(decodeJwtPayload('a.!!!.c')).toBeNull()
    expect(decodeJwtPayload(`a.${b64url('string')}.c`)).toBeNull()
  })

  it('reads exp only when it is a number', () => {
    expect(getJwtExp(makeJwt({ exp: 123 }))).toBe(123)
    expect(getJwtExp(makeJwt({ exp: '123' }))).toBeNull()
    expect(getJwtExp(makeJwt({}))).toBeNull()
  })

  it('compares exp against now with optional skew', () => {
    const now = 1_700_000_000_000
    const token = makeJwt({ exp: now / 1000 + 60 })
    expect(isJwtExpired(token, 0, now)).toBe(false)
    expect(isJwtExpired(token, 59, now)).toBe(false)
    expect(isJwtExpired(token, 60, now)).toBe(true)
    expect(isJwtExpired(makeJwt({ exp: now / 1000 - 1 }), 0, now)).toBe(true)
  })

  it('treats missing or malformed tokens as expired', () => {
    expect(isJwtExpired(null)).toBe(true)
    expect(isJwtExpired('garbage')).toBe(true)
    expect(isJwtExpired(makeJwt({ sub: 'x' }))).toBe(true)
  })
})
