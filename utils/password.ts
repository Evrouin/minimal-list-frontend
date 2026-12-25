/**
 * Password rules shared by register, reset-password and settings (change password).
 * Mirrors the backend rule: 8+ characters with a letter, a number and a symbol.
 */
export type PasswordRule = { id: 'length' | 'letter' | 'number' | 'symbol'; label: string; test: (p: string) => boolean }

export const PASSWORD_RULES: readonly PasswordRule[] = [
  { id: 'length', label: '8+ characters', test: (p) => p.length >= 8 },
  { id: 'letter', label: 'a letter', test: (p) => /[a-z]/i.test(p) },
  { id: 'number', label: 'a number', test: (p) => /\d/.test(p) },
  { id: 'symbol', label: 'a symbol', test: (p) => /[^a-z0-9]/i.test(p) },
]

export const checkPassword = (password: string) => PASSWORD_RULES.map((r) => ({ ...r, met: r.test(password) }))

export const isPasswordValid = (password: string) => PASSWORD_RULES.every((r) => r.test(password))

/** One-line error for the first unmet rule, or null when the password passes. */
export const validatePassword = (password: string): string | null => {
  const missing = PASSWORD_RULES.filter((r) => !r.test(password))
  if (!missing.length) return null
  return `your password needs ${missing.map((r) => r.label).join(', ')}.`
}

/** Maps backend password validator messages to UI copy. Returns null when the message is not about the password. */
export const passwordServerError = (message: string): string | null => {
  const m = message.toLowerCase()
  if (m.includes('too common')) return 'this password is too common. pick another one.'
  if (m.includes('too similar')) return 'this password is too close to your email.'
  if (m.includes('entirely numeric')) return "a password can't be only numbers."
  if (m.includes('too short')) return 'your password needs 8+ characters.'
  return null
}
