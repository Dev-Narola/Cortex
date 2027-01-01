/** useSessionRestore: what happens to a saved session after a reload. */

import { renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useSessionRestore } from "@/hooks/auth/useSessionRestore"
import { useAuthStore } from "@/lib/auth/store"

const fetchMock = vi.fn()

function seed(expiresAt: number) {
  useAuthStore.setState({ hydrated: true, accessToken: "old", refreshToken: "rt-1", expiresAt })
}

describe("useSessionRestore", () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal("fetch", fetchMock)
    useAuthStore.getState().clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    useAuthStore.getState().clear()
  })

  it("does not call the server while the access token is valid", async () => {
    seed(Date.now() + 100_000)
    renderHook(() => useSessionRestore())
    await waitFor(() => expect(useAuthStore.getState().restored).toBe(true))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("refreshes an expired token, and takes the role the user has now", async () => {
    seed(Date.now() - 1000)
    fetchMock.mockResolvedValueOnce(
      Response.json({
        access_token: "new",
        refresh_token: "rt-2",
        expires_in: 3600,
        user: { id: "u-1", email: "ada@cortex.dev", role: "viewer", tenant_id: "t-1" },
        tenant: { id: "t-1", slug: "acme", name: "Acme" },
      }),
    )
    renderHook(() => useSessionRestore())
    await waitFor(() => expect(useAuthStore.getState().restored).toBe(true))
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({ refresh_token: "rt-1" })
    expect(useAuthStore.getState()).toMatchObject({
      accessToken: "new",
      refreshToken: "rt-2",
      user: { role: "viewer" },
    })
  })

  it("signs out when the server rejects the refresh token", async () => {
    seed(Date.now() - 1000)
    fetchMock.mockResolvedValue(new Response("{}", { status: 401 }))
    renderHook(() => useSessionRestore())
    await waitFor(() => expect(useAuthStore.getState().restored).toBe(true))
    expect(useAuthStore.getState().accessToken).toBeNull()
  })

  it("keeps the session when the server cannot be reached", async () => {
    seed(Date.now() - 1000)
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"))
    renderHook(() => useSessionRestore())
    await waitFor(() => expect(useAuthStore.getState().restored).toBe(true))
    expect(useAuthStore.getState().refreshToken).toBe("rt-1")
  })
})
