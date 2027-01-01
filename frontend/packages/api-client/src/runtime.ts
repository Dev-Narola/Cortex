/** Fetch wrapper: bearer token, one refresh and retry on 401, and readable errors. */

import { publicEnv } from "@cortex/config"

export type AccessTokenProvider = () => string | null | Promise<string | null>
export type RefreshHandler = () => Promise<boolean>
/** Called on a 429, with the `Retry-After` header in milliseconds when it is there. */
export type RateLimitedHandler = (input: {
  retryAfterMs: number | null
  message: string | null
}) => void

export interface ApiClientConfig {
  baseUrl?: string
  getAccessToken?: AccessTokenProvider
  onUnauthorized?: RefreshHandler
  onRateLimited?: RateLimitedHandler
}

export interface RequestOptions {
  /** `undefined` and `null` values are left out. */
  query?: Record<string, unknown>
  signal?: AbortSignal
}

/** The server's own words: `{message}`, `{detail: "…"}` or `{detail: {message}}`. */
export function messageFromBody(body: unknown): string | null {
  if (!body || typeof body !== "object") return null
  const { message, detail } = body as { message?: unknown; detail?: unknown }
  if (typeof message === "string" && message) return message
  if (typeof detail === "string" && detail) return detail
  return Array.isArray(detail) ? null : messageFromBody(detail)
}

export class ApiError extends Error {
  public readonly status: number
  public readonly body: unknown

  constructor(status: number, body: unknown) {
    super(messageFromBody(body) ?? `API error ${status}`)
    this.name = "ApiError"
    this.status = status
    this.body = body
  }
}

export class ApiClient {
  private baseUrl: string
  private getAccessToken?: AccessTokenProvider
  private onUnauthorized?: RefreshHandler
  private onRateLimited?: RateLimitedHandler

  constructor(config: ApiClientConfig = {}) {
    this.baseUrl = config.baseUrl ?? publicEnv.NEXT_PUBLIC_API_URL
    this.getAccessToken = config.getAccessToken
    this.onUnauthorized = config.onUnauthorized
    this.onRateLimited = config.onRateLimited
  }

  async request<T = unknown>(
    method: string,
    path: string,
    { body, query, signal }: RequestOptions & { body?: unknown } = {},
  ): Promise<T> {
    const url = new URL(path, this.baseUrl)
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value))
    }

    const isForm = body instanceof FormData
    const send = async () => {
      const token = await this.getAccessToken?.()
      return fetch(url.toString(), {
        method,
        headers: {
          Accept: "application/json",
          // The browser sets the type of a form itself, with its boundary.
          ...(isForm ? {} : { "Content-Type": "application/json" }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: isForm ? body : body ? JSON.stringify(body) : undefined,
        signal,
        // Bearer auth, no cookies. Browsers refuse "include" when the API allows the origin `*`.
        credentials: "omit",
      })
    }

    let res = await send()
    // A 401 from an auth route means wrong credentials, not an expired session.
    if (res.status === 401 && this.onUnauthorized && !path.startsWith("/api/v1/auth/")) {
      if (await this.onUnauthorized()) res = await send()
    }

    if (!res.ok) {
      const body = await res.json().catch(() => null)
      if (res.status === 429 && this.onRateLimited) {
        const retryHeader = res.headers.get("Retry-After")
        const retrySeconds = retryHeader ? Number.parseInt(retryHeader, 10) : Number.NaN
        const retryAfterMs = Number.isFinite(retrySeconds) ? retrySeconds * 1000 : null
        this.onRateLimited({ retryAfterMs, message: messageFromBody(body) })
      }
      throw new ApiError(res.status, body)
    }

    if (res.status === 204) return undefined as T
    return (await res.json()) as T
  }

  get<T = unknown>(path: string, options?: RequestOptions) {
    return this.request<T>("GET", path, options)
  }
  post<T = unknown>(path: string, body?: unknown, options?: RequestOptions) {
    return this.request<T>("POST", path, { body, ...options })
  }
  patch<T = unknown>(path: string, body?: unknown, options?: RequestOptions) {
    return this.request<T>("PATCH", path, { body, ...options })
  }
  delete<T = unknown>(path: string, options?: RequestOptions) {
    return this.request<T>("DELETE", path, options)
  }
}
