import { describe, it, expect } from 'vitest'
import { checkPassword, isPasswordValid, passwordServerError, validatePassword } from '~/utils/password'

describe('password rules', () => {
  it('checks each rule', () => {
    const met = Object.fromEntries(checkPassword('abc1').map((r) => [r.id, r.met]))
    expect(met).toEqual({ length: false, letter: true, number: true, symbol: false })
  })

  it('accepts 8+ characters with a letter, a number and a symbol', () => {
    expect(isPasswordValid('abcd123!')).toBe(true)
    expect(validatePassword('abcd123!')).toBeNull()
    expect(isPasswordValid('abcdefgh1')).toBe(false)
  })

  it('names every missing rule', () => {
    expect(validatePassword('abc')).toBe('your password needs 8+ characters, a number, a symbol.')
  })

  it('maps backend validator messages', () => {
    expect(passwordServerError('This password is too common.')).toMatch('too common')
    expect(passwordServerError('The password is too similar to the email.')).toMatch('close to your email')
    expect(passwordServerError('invalid token')).toBeNull()
  })
})
