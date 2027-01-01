/** The API keys page: who may do what, its states, and the way from a new key to a revoked one. */

import { ApiError } from "@cortex/api-client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiKeysPanel } from "@/components/settings/api-keys/api-keys-panel"
import { useAuthStore } from "@/lib/auth/store"

const getMock = vi.fn()
const postMock = vi.fn()
const deleteMock = vi.fn()

vi.mock("@/lib/auth/api-client", () => ({
  getApiClient: () => ({
    get: getMock,
    post: postMock,
    delete: deleteMock,
  }),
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
  postMock.mockReset()
  deleteMock.mockReset()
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

describe("ApiKeysPanel", () => {
  describe("permission gate (derived from actual backend `require_admin`)", () => {
    it("owner → Generate button visible", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce([])
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("api-keys-generate-button")).toBeInTheDocument()
      })
    })

    it("admin → Generate button visible", async () => {
      setRole("admin")
      getMock.mockResolvedValueOnce([])
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("api-keys-generate-button")).toBeInTheDocument()
      })
    })

    it("tells a viewer who may see the keys when the API answers 403", async () => {
      setRole("viewer")
      getMock.mockRejectedValueOnce(new ApiError(403, { message: "Insufficient role" }))
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      expect(await screen.findByText("You can't see the API keys")).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument()
    })

    it("member → Generate button hidden, but list still renders", async () => {
      setRole("member")
      getMock.mockResolvedValueOnce([])
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("api-keys-panel-empty")).toBeInTheDocument()
      })
      expect(screen.queryByTestId("api-keys-generate-button")).not.toBeInTheDocument()
    })
  })

  describe("data states", () => {
    it("renders a skeleton while the query is in flight", () => {
      setRole("owner")
      getMock.mockReturnValueOnce(new Promise(() => {}))
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      expect(screen.getByTestId("api-keys-panel-skeleton")).toBeInTheDocument()
    })

    it("renders the error state with a button to try again when the query fails", async () => {
      setRole("owner")
      getMock.mockRejectedValueOnce(new Error("Network down"))
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByText(/couldn't load the api keys/i)).toBeInTheDocument()
      })
      expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument()
    })

    it("renders the empty state with the action button when the list is empty", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce([])
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("api-keys-panel-empty")).toBeInTheDocument()
      })
      expect(screen.getAllByRole("button", { name: "Create key" })).toHaveLength(2)
    })

    it("renders the table with rows when the list is non-empty", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce([
        {
          id: "k-1",
          tenant_id: "t-1",
          name: "CI Pipeline",
          scopes: ["documents:read"],
          last_used_at: "2026-08-18T10:00:00Z",
          revoked_at: null,
          created_at: "2026-08-15T09:00:00Z",
        },
        {
          id: "k-2",
          tenant_id: "t-1",
          name: "Research Bot",
          scopes: [],
          last_used_at: null,
          revoked_at: "2026-08-17T12:00:00Z",
          created_at: "2026-08-12T08:00:00Z",
        },
      ])
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("api-keys-table")).toBeInTheDocument()
      })
      expect(screen.getByTestId("api-key-row-k-1")).toBeInTheDocument()
      expect(screen.getByTestId("api-key-row-k-2")).toBeInTheDocument()
      expect(screen.getByTestId("api-key-row-k-1")).toHaveTextContent("Read documents")
      expect(screen.queryByTestId("api-key-status-k-1")).not.toBeInTheDocument()
      expect(screen.getByTestId("api-key-row-k-2")).toHaveTextContent("Nothing")
      expect(screen.getByTestId("api-key-status-k-2")).toHaveTextContent("Revoked")
    })
  })

  describe("status / revoke visibility", () => {
    it("revoked keys do NOT show a Revoke action", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce([
        {
          id: "k-revoked",
          tenant_id: "t-1",
          name: "Old Key",
          scopes: [],
          last_used_at: null,
          revoked_at: "2026-08-10T00:00:00Z",
          created_at: "2026-08-01T00:00:00Z",
        },
      ])
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("api-key-row-k-revoked")).toBeInTheDocument()
      })
      expect(screen.queryByTestId("api-key-revoke-k-revoked")).not.toBeInTheDocument()
    })

    it("active keys show a Revoke action for admin users", async () => {
      setRole("admin")
      getMock.mockResolvedValueOnce([
        {
          id: "k-active",
          tenant_id: "t-1",
          name: "Live Key",
          scopes: [],
          last_used_at: null,
          revoked_at: null,
          created_at: "2026-08-19T00:00:00Z",
        },
      ])
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("api-key-revoke-k-active")).toBeInTheDocument()
      })
    })

    it("active keys do NOT show a Revoke action for member users", async () => {
      setRole("member")
      getMock.mockResolvedValueOnce([
        {
          id: "k-active",
          tenant_id: "t-1",
          name: "Live Key",
          scopes: [],
          last_used_at: null,
          revoked_at: null,
          created_at: "2026-08-19T00:00:00Z",
        },
      ])
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("api-key-row-k-active")).toBeInTheDocument()
      })
      expect(screen.queryByTestId("api-key-revoke-k-active")).not.toBeInTheDocument()
    })
  })

  describe("one-time key lifecycle", () => {
    it("open the generate modal → submit → reveal shows the raw key → Done clears it", async () => {
      const user = userEvent.setup()
      setRole("owner")
      getMock.mockResolvedValueOnce([])
      postMock.mockResolvedValueOnce({
        id: "k-new",
        tenant_id: "t-1",
        name: "My Key",
        scopes: [],
        last_used_at: null,
        revoked_at: null,
        created_at: "2026-08-19T00:00:00Z",
        raw_key: "cx_live_abc123_TESTONLY",
      })
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      const generateBtn = await screen.findByTestId("api-keys-generate-button")
      fireEvent.click(generateBtn)
      const input = await screen.findByTestId("api-key-name-input")
      await user.type(input, "My Key")
      fireEvent.click(screen.getByTestId("api-key-submit"))
      await waitFor(() => {
        expect(screen.getByTestId("api-key-reveal-modal")).toBeInTheDocument()
      })
      const revealValue = screen.getByTestId("api-key-reveal-value")
      expect(revealValue).toHaveTextContent("cx_live_abc123_TESTONLY")
      fireEvent.click(screen.getByTestId("api-key-reveal-done"))
      await waitFor(() => {
        expect(screen.queryByTestId("api-key-reveal-modal")).not.toBeInTheDocument()
      })
    })
  })

  describe("revoke flow", () => {
    it("open confirm → cancel → no mutation fires", async () => {
      const user = userEvent.setup()
      setRole("owner")
      getMock.mockResolvedValueOnce([
        {
          id: "k-1",
          tenant_id: "t-1",
          name: "My Key",
          scopes: [],
          last_used_at: null,
          revoked_at: null,
          created_at: "2026-08-19T00:00:00Z",
        },
      ])
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      const revokeBtn = await screen.findByTestId("api-key-revoke-k-1")
      fireEvent.click(revokeBtn)
      const confirm = await screen.findByTestId("revoke-api-key-confirm")
      expect(confirm).toBeInTheDocument()
      await user.click(screen.getByTestId("revoke-api-key-cancel"))
      expect(deleteMock).not.toHaveBeenCalled()
    })

    it("keeps the dialog open and says why when revoking fails", async () => {
      const user = userEvent.setup()
      setRole("owner")
      getMock.mockResolvedValueOnce([
        {
          id: "k-1",
          tenant_id: "t-1",
          name: "My Key",
          scopes: [],
          last_used_at: null,
          revoked_at: null,
          created_at: "2026-08-19T00:00:00Z",
        },
      ])
      deleteMock.mockRejectedValueOnce(new ApiError(500, {}))
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      fireEvent.click(await screen.findByTestId("api-key-revoke-k-1"))
      await user.click(await screen.findByTestId("revoke-api-key-confirm-button"))
      expect(await screen.findByRole("alert")).toHaveTextContent(/server hit an error/i)
      expect(screen.getByTestId("revoke-api-key-confirm")).toBeInTheDocument()
    })

    it("open confirm → confirm → DELETE /api-keys/{id} fires", async () => {
      const user = userEvent.setup()
      setRole("owner")
      getMock.mockResolvedValueOnce([
        {
          id: "k-1",
          tenant_id: "t-1",
          name: "My Key",
          scopes: [],
          last_used_at: null,
          revoked_at: null,
          created_at: "2026-08-19T00:00:00Z",
        },
      ])
      getMock.mockResolvedValueOnce([])
      deleteMock.mockResolvedValueOnce({
        id: "k-1",
        tenant_id: "t-1",
        name: "My Key",
        scopes: [],
        last_used_at: null,
        revoked_at: "2026-08-19T00:00:00Z",
        created_at: "2026-08-19T00:00:00Z",
      })
      render(<ApiKeysPanel />, { wrapper: makeWrapper() })
      const revokeBtn = await screen.findByTestId("api-key-revoke-k-1")
      fireEvent.click(revokeBtn)
      const confirmBtn = await screen.findByTestId("revoke-api-key-confirm-button")
      await user.click(confirmBtn)
      await waitFor(() => {
        expect(deleteMock).toHaveBeenCalledWith("/api/v1/api-keys/k-1")
      })
    })
  })
})
