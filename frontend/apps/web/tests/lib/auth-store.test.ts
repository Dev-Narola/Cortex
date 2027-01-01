/** Auth store: the session, when it expires, and the cookie that the middleware reads. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { AUTH_HINT_COOKIE, type AuthSession, useAuthStore } from "@/lib/auth/store"

function clearAuthCookie() {
  document.cookie = `${AUTH_HINT_COOKIE}=; Path=/; Max-Age=0`
}

function readAuthCookie(): string | null {
  const all = document.cookie.split(";")
  for (const raw of all) {
    const trimmed = raw.trim()
    if (trimmed.startsWith(`${AUTH_HINT_COOKIE}=`)) {
      return trimmed.slice(AUTH_HINT_COOKIE.length + 1)
    }
  }
  return null
}

const sampleSession: AuthSession = {
  accessToken: "jwt-abc",
  refreshToken: "rt-xyz",
  expiresIn: 3600,
  user: {
    id: "user-1",
    email: "ada@cortex.dev",
    role: "owner",
    tenantId: "tenant-1",
  },
  tenant: {
    id: "tenant-1",
    slug: "acme",
    name: "Acme",
  },
}

describe("auth store", () => {
  beforeEach(() => {
    useAuthStore.getState().clear()
    clearAuthCookie()
  })

  afterEach(() => {
    useAuthStore.getState().clear()
    clearAuthCookie()
  })

  it("starts empty", () => {
    const s = useAuthStore.getState()
    expect(s.accessToken).toBeNull()
    expect(s.refreshToken).toBeNull()
    expect(s.user).toBeNull()
    expect(s.tenant).toBeNull()
    expect(s.expiresAt).toBeNull()
    expect(s.isAuthenticated()).toBe(false)
  })

  it("login() writes the session + sets the cookie hint", () => {
    useAuthStore.getState().login(sampleSession)
    const s = useAuthStore.getState()
    expect(s.accessToken).toBe("jwt-abc")
    expect(s.refreshToken).toBe("rt-xyz")
    expect(s.user?.email).toBe("ada@cortex.dev")
    expect(s.tenant?.slug).toBe("acme")
    expect(s.expiresAt).toBeGreaterThan(Date.now())
    expect(s.isAuthenticated()).toBe(true)
    expect(readAuthCookie()).toBe("1")
  })

  it("logout() clears the session at once and revokes the refresh token", () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
    vi.stubGlobal("fetch", fetchMock)
    useAuthStore.getState().login(sampleSession)
    expect(readAuthCookie()).toBe("1")
    useAuthStore.getState().logout()
    vi.unstubAllGlobals()

    const s = useAuthStore.getState()
    expect(s.accessToken).toBeNull()
    expect(s.user).toBeNull()
    expect(s.isAuthenticated()).toBe(false)
    const cookie = readAuthCookie()
    expect(cookie === null || cookie === "").toBe(true)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/\/api\/v1\/auth\/logout$/)
    expect(JSON.parse(init.body as string)).toEqual({ refresh_token: "rt-xyz" })
  })

  it("clear() hard-clears without telling the backend", () => {
    useAuthStore.getState().login(sampleSession)
    useAuthStore.getState().clear()
    const s = useAuthStore.getState()
    expect(s.accessToken).toBeNull()
    expect(s.user).toBeNull()
    expect(s.isAuthenticated()).toBe(false)
    // happy-dom can keep a cookie with `Max-Age=0` as an empty one.
    const cookie = readAuthCookie()
    expect(cookie === null || cookie === "").toBe(true)
  })

  it("isAuthenticated() returns false when the token is expired", () => {
    useAuthStore.getState().login({ ...sampleSession, expiresIn: -10 })
    expect(useAuthStore.getState().isAuthenticated()).toBe(false)
  })
})
