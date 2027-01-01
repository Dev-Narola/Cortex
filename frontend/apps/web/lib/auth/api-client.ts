/**
 * The one `ApiClient` of the app, wired to the auth store: it adds the bearer token,
 * refreshes the session once on a 401, and reports rate limits to the shared banner.
 */

"use client"

import { ApiClient } from "@cortex/api-client"
import { publicEnv } from "@cortex/config"

import { showRateLimit } from "@/hooks/system/rateLimitStore"

import { toSession } from "./session"
import { useAuthStore } from "./store"

let cached: ApiClient | null = null
let refreshPromise: Promise<boolean> | null = null

/** Statuses that mean "this refresh token is no good". Anything else is a passing problem. */
const REFRESH_REJECTED = new Set([400, 401, 403, 422])

async function performRefresh(): Promise<boolean> {
  const { refreshToken } = useAuthStore.getState()
  if (!refreshToken) return false
  try {
    const res = await fetch(`${publicEnv.NEXT_PUBLIC_API_URL}/api/v1/auth/refresh`, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    })
    if (REFRESH_REJECTED.has(res.status)) {
      useAuthStore.getState().logout()
      // A full page load drops the query cache and every in-memory store, so the
      // next person to sign in in this tab cannot see this workspace's data.
      const here = window.location.pathname + window.location.search
      window.location.assign(`/login?next=${encodeURIComponent(here)}`)
      return false
    }
    if (!res.ok) return false
    const session = toSession(await res.json())
    // The user signed out while the refresh was running: do not sign them back in.
    if (useAuthStore.getState().refreshToken !== refreshToken) return false
    useAuthStore.getState().login(session)
    return true
  } catch {
    // No connection: keep the tokens, the next request tries again.
    return false
  }
}

/** Get a new access token. Calls made at the same time share one request. */
export function refreshSession(): Promise<boolean> {
  refreshPromise ??= performRefresh().finally(() => {
    refreshPromise = null
  })
  return refreshPromise
}

export function getApiClient(): ApiClient {
  cached ??= new ApiClient({
    baseUrl: publicEnv.NEXT_PUBLIC_API_URL,
    getAccessToken: () => useAuthStore.getState().accessToken,
    onUnauthorized: refreshSession,
    onRateLimited: ({ retryAfterMs, message }) => showRateLimit(message, retryAfterMs),
  })
  return cached
}
