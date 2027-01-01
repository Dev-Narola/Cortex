/** ProtectedRoute: who sees the page, and where everybody else is sent. */

import { render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const replaceMock = vi.fn()
const pushMock = vi.fn()

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
  useSearchParams: () => new URLSearchParams(),
}))

import { ProtectedRoute } from "@/components/auth"
import { useAuthStore } from "@/lib/auth/store"

describe("ProtectedRoute", () => {
  beforeEach(() => {
    replaceMock.mockReset()
    pushMock.mockReset()
    useAuthStore.getState().clear()
    useAuthStore.setState({ hydrated: true, restored: true, isRestoring: false })
  })

  afterEach(() => {
    useAuthStore.getState().clear()
  })

  it("renders the loading shell when not yet hydrated", () => {
    useAuthStore.setState({ hydrated: false })
    render(
      <ProtectedRoute>
        <div>secret content</div>
      </ProtectedRoute>,
    )
    expect(screen.getByText("Restoring your session…")).toBeInTheDocument()
    expect(screen.queryByText("secret content")).not.toBeInTheDocument()
  })

  it("renders the children when authenticated", () => {
    useAuthStore.setState({
      hydrated: true,
      accessToken: "jwt-1",
      refreshToken: "rt-1",
      user: {
        id: "u",
        email: "a@b.c",
        role: "owner",
        tenantId: "t",
      },
      tenant: { id: "t", slug: "acme", name: "Acme" },
      expiresAt: Date.now() + 60_000,
    })
    render(
      <ProtectedRoute>
        <div>secret content</div>
      </ProtectedRoute>,
    )
    expect(screen.getByText("secret content")).toBeInTheDocument()
    expect(replaceMock).not.toHaveBeenCalled()
  })

  it("redirects to /login when unauthenticated", async () => {
    render(
      <ProtectedRoute>
        <div>secret content</div>
      </ProtectedRoute>,
    )
    await Promise.resolve()
    expect(replaceMock).toHaveBeenCalledTimes(1)
    const calledWith = replaceMock.mock.calls[0]?.[0] as string
    expect(calledWith).toMatch(/^\/login/)
    expect(calledWith).toContain("next=")
  })

  it("redirects already-authenticated users away from auth pages", async () => {
    useAuthStore.setState({
      hydrated: true,
      accessToken: "jwt-1",
      refreshToken: "rt-1",
      user: { id: "u", email: "a@b.c", role: "owner", tenantId: "t" },
      tenant: { id: "t", slug: "acme", name: "Acme" },
      expiresAt: Date.now() + 60_000,
    })
    render(
      <ProtectedRoute redirectIfAuthenticatedTo="/app">
        <div>login form</div>
      </ProtectedRoute>,
    )
    await Promise.resolve()
    expect(replaceMock).toHaveBeenCalledWith("/app")
  })
})
