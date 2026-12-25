import type {
  User,
  AuthTokens,
  LoginPayload,
  RegisterPayload,
  ChangePasswordPayload,
  PasswordResetRequestPayload,
  PasswordResetConfirmPayload,
} from '../types/auth'

let sessionsHeaderUnsupported = false

export const useAuthApi = () => {
  const { request } = useApiFetch()
  const base = '/api/auth'

  return {
    login: (payload: LoginPayload) => request<AuthTokens>(`${base}/login/`, { method: 'POST', body: payload }),

    register: (payload: RegisterPayload) =>
      request<{ message: string }>(`${base}/register/`, {
        method: 'POST',
        body: payload,
      }),

    resendVerification: (email: string) =>
      request<{ message: string }>(`${base}/resend-verification/`, {
        method: 'POST',
        body: { email },
      }),

    googleLogin: (token: string) =>
      request<{ tokens: AuthTokens; user: User }>(`${base}/login/google/`, {
        method: 'POST',
        body: { token },
      }),

    fetchProfile: () => request<User>(`${base}/profile/`),

    updateProfile: (data: Partial<User> | FormData) => request<User>(`${base}/profile/`, { method: 'PATCH', body: data }),

    changePassword: (payload: ChangePasswordPayload) =>
      request<{ message: string; tokens: { access: string; refresh: string } }>(`${base}/change-password/`, {
        method: 'PUT',
        body: payload,
      }),

    setPassword: (payload: { new_password: string; confirm_password: string; current_password?: string }) =>
      request<{ message: string; tokens: AuthTokens }>(`${base}/set-password/`, { method: 'POST', body: payload }),

    logout: (refresh: string) =>
      request<{ message: string }>(`${base}/logout/`, {
        method: 'POST',
        body: { refresh },
      }),

    verifyEmail: (token: string) =>
      request<{ message: string }>(`${base}/verify-email/${token}/`, {
        method: 'POST',
      }),

    requestPasswordReset: (payload: PasswordResetRequestPayload) =>
      request<{ message: string }>(`${base}/password-reset/`, {
        method: 'POST',
        body: payload,
      }),

    confirmPasswordReset: (payload: PasswordResetConfirmPayload) =>
      request<{ message: string }>(`${base}/password-reset/confirm/`, {
        method: 'POST',
        body: payload,
      }),

    deleteAccount: (password?: string) => request(`${base}/delete-account/`, { method: 'DELETE', body: password ? { password } : {} }),

    /**
     * The current refresh token goes in the X-Refresh-Token header, not the URL (C-08), so it stays
     * out of logs and history. A backend whose CORS config does not allow that header yet fails the
     * preflight (no response at all); then this falls back once to the old `?refresh=` query.
     */
    listSessions: async (refresh?: string) => {
      type Sessions = import('~/types/auth').Session[]
      if (!refresh) return request<Sessions>(`${base}/sessions/`)
      if (!sessionsHeaderUnsupported) {
        try {
          return await request<Sessions>(`${base}/sessions/`, { headers: { 'X-Refresh-Token': refresh } })
        } catch (e) {
          if (!(e as { network?: boolean })?.network) throw e
          sessionsHeaderUnsupported = true
        }
      }
      return request<Sessions>(`${base}/sessions/?refresh=${encodeURIComponent(refresh)}`)
    },

    revokeSession: (id: number) => request(`${base}/sessions/${id}/`, { method: 'DELETE' }),

    revokeOtherSessions: (refresh: string) => request(`${base}/sessions/revoke-others/`, { method: 'DELETE', body: { refresh } }),

    unlockAccount: (token: string) => request<{ message: string }>(`${base}/unlock-account/${token}/`, { method: 'POST' }),

    deactivateAccount: () => request<{ message: string }>(`${base}/deactivate/`, { method: 'POST' }),

    resendReactivation: (email: string) =>
      request<{ message: string }>(`${base}/resend-reactivation/`, { method: 'POST', body: { email } }),

    reactivateAccount: (token: string) => request<{ message: string }>(`${base}/reactivate/${token}/`, { method: 'POST' }),

    recoverAccount: (token: string) => request<{ message: string }>(`${base}/recover-account/${token}/`, { method: 'POST' }),
  }
}
