export interface FetchError {
  name?: string
  response?: { status?: number; _data?: Record<string, unknown>; headers?: Headers }
  message?: string
}

export interface RequestOptions extends Record<string, unknown> {
  _retried?: boolean
  headers?: Record<string, string>
  signal?: AbortSignal | null
}

export interface CardRef {
  $el?: HTMLElement
}
