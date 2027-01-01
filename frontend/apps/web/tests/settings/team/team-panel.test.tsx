/** The team page: who may see and change what. */

import { ApiError } from "@cortex/api-client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { TeamPanel } from "@/components/settings/team/team-panel"
import { useAuthStore } from "@/lib/auth/store"

const getMock = vi.fn()
const patchMock = vi.fn()
const postMock = vi.fn()

vi.mock("@/lib/auth/api-client", () => ({
  getApiClient: () => ({ get: getMock, post: postMock, patch: patchMock }),
}))

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false },
    },
  })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
}

function setRole(role: "owner" | "admin" | "member" | "viewer") {
  useAuthStore.setState({
    user: { id: "u-1", email: "ada@cortex.dev", role, tenantId: "t-1" },
    tenant: { id: "t-1", slug: "acme", name: "Acme" },
    accessToken: "jwt",
    refreshToken: "rt",
    expiresAt: Date.now() + 60_000,
    hydrated: true,
    restored: true,
  })
}

beforeEach(() => {
  getMock.mockReset()
  patchMock.mockReset()
  postMock.mockReset()
  useAuthStore.setState({
    accessToken: null,
    refreshToken: null,
    user: null,
    tenant: null,
    expiresAt: null,
    hydrated: false,
    restored: false,
    isRestoring: false,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("TeamPanel", () => {
  describe("permission gate", () => {
    it("owner → Invite button visible", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce([])
      render(<TeamPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("team-invite-button")).toBeInTheDocument()
      })
    })

    it("admin → Invite button visible", async () => {
      setRole("admin")
      getMock.mockResolvedValueOnce([])
      render(<TeamPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("team-invite-button")).toBeInTheDocument()
      })
    })

    it("member → Invite button hidden", async () => {
      setRole("member")
      render(<TeamPanel />, { wrapper: makeWrapper() })
      expect(screen.getByTestId("team-panel-restricted")).toBeInTheDocument()
      expect(screen.queryByTestId("team-invite-button")).not.toBeInTheDocument()
      // The roster endpoint is owner/admin-only: never called for this role.
      expect(getMock).not.toHaveBeenCalled()
    })

    it("viewer → Invite button hidden", async () => {
      setRole("viewer")
      render(<TeamPanel />, { wrapper: makeWrapper() })
      expect(screen.getByTestId("team-panel-restricted")).toBeInTheDocument()
      expect(screen.queryByTestId("team-invite-button")).not.toBeInTheDocument()
      // The roster endpoint is owner/admin-only: never called for this role.
      expect(getMock).not.toHaveBeenCalled()
    })
  })

  describe("data states", () => {
    it("renders a skeleton while the query is in flight", () => {
      setRole("owner")
      getMock.mockReturnValueOnce(new Promise(() => {}))
      render(<TeamPanel />, { wrapper: makeWrapper() })
      expect(screen.getByTestId("team-panel-skeleton")).toBeInTheDocument()
    })

    it("renders the error state with a button to try again when the query fails", async () => {
      setRole("owner")
      getMock.mockRejectedValueOnce(new ApiError(404, { message: "Not implemented" }))
      render(<TeamPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByText(/couldn't load the team/i)).toBeInTheDocument()
      })
      expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument()
    })

    it("renders the empty state with the action button when the roster is empty", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce([])
      render(<TeamPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("team-panel-empty")).toBeInTheDocument()
      })
      expect(screen.getAllByRole("button", { name: "Invite a teammate" })).toHaveLength(2)
    })

    it("renders the member table when the roster is non-empty", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce([
        {
          id: "u-1",
          email: "ada@cortex.dev",
          full_name: "Ada Lovelace",
          role: "owner",
          created_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "u-2",
          email: "bob@cortex.dev",
          full_name: null,
          role: "member",
          created_at: "2026-02-15T00:00:00Z",
        },
      ])
      render(<TeamPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("team-member-table")).toBeInTheDocument()
      })
      expect(screen.getByTestId("team-row-u-1")).toBeInTheDocument()
      expect(screen.getByTestId("team-row-u-2")).toBeInTheDocument()
      const ownerBadge = screen.getByTestId("team-role-u-1")
      expect(ownerBadge).toHaveTextContent(/owner/i)
      const memberBadge = screen.getByTestId("team-role-u-2")
      expect(memberBadge).toHaveTextContent(/member/i)
    })

    it("calls the api-client with the expected URL (endpoint pinning)", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce([])
      render(<TeamPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(getMock).toHaveBeenCalledWith("/api/v1/users", expect.objectContaining({}))
      })
    })
  })

  describe("member management", () => {
    const roster = [
      {
        id: "u-1",
        email: "ada@cortex.dev",
        full_name: "Ada",
        role: "owner",
        is_active: true,
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "u-2",
        email: "bob@cortex.dev",
        full_name: null,
        role: "member",
        is_active: true,
        created_at: "2026-02-15T00:00:00Z",
      },
      {
        id: "u-3",
        email: "cy@cortex.dev",
        full_name: null,
        role: "admin",
        is_active: true,
        created_at: "2026-03-01T00:00:00Z",
      },
    ]

    it("owner can deactivate another member, after a question", async () => {
      setRole("owner")
      getMock.mockResolvedValue(roster)
      patchMock.mockResolvedValueOnce({ ...roster[1], is_active: false })
      render(<TeamPanel />, { wrapper: makeWrapper() })
      const toggle = await screen.findByTestId("team-toggle-u-2")
      fireEvent.click(toggle)
      expect(patchMock).not.toHaveBeenCalled()
      const dialog = await screen.findByTestId("deactivate-confirm")
      fireEvent.click(within(dialog).getByRole("button", { name: "Deactivate" }))
      await waitFor(() =>
        expect(patchMock).toHaveBeenCalledWith("/api/v1/users/u-2", { is_active: false }),
      )
    })

    it("owner can issue a one-time password reset link for a member", async () => {
      setRole("owner")
      getMock.mockResolvedValue(roster)
      postMock.mockResolvedValueOnce({ reset_token: "rst_abc123456789", expires_in: 3600 })
      render(<TeamPanel />, { wrapper: makeWrapper() })
      ;(await screen.findByTestId("team-reset-u-2")).click()
      await waitFor(() => expect(postMock).toHaveBeenCalledWith("/api/v1/users/u-2/password-reset"))
      expect(await screen.findByRole("group", { name: "Password reset link" })).toHaveTextContent(
        `${window.location.origin}/reset-password?token=rst_abc123456789`,
      )
      expect(screen.getByTestId("reset-link-dialog")).toHaveTextContent(/expires in 1 hour/i)
    })

    it("nobody gets actions on their own row", async () => {
      setRole("owner")
      getMock.mockResolvedValue(roster)
      render(<TeamPanel />, { wrapper: makeWrapper() })
      await screen.findByTestId("team-row-u-1")
      expect(screen.queryByTestId("team-toggle-u-1")).not.toBeInTheDocument()
    })

    it("an admin can manage members but not other admins", async () => {
      useAuthStore.setState({
        user: { id: "u-9", email: "admin@cortex.dev", role: "admin", tenantId: "t-1" },
      })
      getMock.mockResolvedValue(roster)
      render(<TeamPanel />, { wrapper: makeWrapper() })
      expect(await screen.findByTestId("team-toggle-u-2")).toBeInTheDocument()
      expect(screen.queryByTestId("team-toggle-u-3")).not.toBeInTheDocument()
      expect(screen.queryByTestId("team-toggle-u-1")).not.toBeInTheDocument()
    })
  })
})
