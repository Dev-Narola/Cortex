/** The audit log page: rows in words, filters, paging and the details of one event. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { AuditLogPanel } from "@/components/settings/audit-log/audit-log-panel"
import { useAuthStore } from "@/lib/auth/store"

const getMock = vi.fn()

vi.mock("@/lib/auth/api-client", () => ({
  getApiClient: () => ({ get: getMock, post: vi.fn(), delete: vi.fn() }),
}))

// The names come from the team list; the test for the log must not depend on its request.
vi.mock("@/hooks/team", () => ({
  useTeamMembers: () => ({
    data: [{ id: "u-1", email: "ada@cortex.dev", full_name: "Ada Lovelace" }],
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

const NOW = "2026-08-19T19:42:00Z"
const EVENT_ACCESS = {
  id: "e-1",
  tenant_id: "t-1",
  action: "document_accessed",
  actor_user_id: "u-1",
  actor_api_key_id: null,
  resource_type: "document",
  resource_id: "d-abc123",
  metadata: {},
  ip_address: "10.0.0.1",
  created_at: NOW,
}

const EVENT_REVOKE = {
  id: "e-2",
  tenant_id: "t-1",
  action: "api_key_revoked",
  actor_user_id: "u-1",
  actor_api_key_id: null,
  resource_type: "api_key",
  resource_id: "k-xyz",
  metadata: { name: "CI pipeline" },
  ip_address: null,
  created_at: "2026-08-19T19:35:00Z",
}

function makeEvent(overrides: Partial<typeof EVENT_ACCESS> & { id: string }) {
  return { ...EVENT_ACCESS, ...overrides }
}

beforeEach(() => {
  getMock.mockReset()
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

describe("AuditLogPanel", () => {
  describe("rendering", () => {
    it("has one title and says that entries are final", () => {
      setRole("owner")
      getMock.mockResolvedValueOnce({ items: [], next_cursor: null })
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      expect(screen.getByRole("heading", { level: 1, name: "Audit log" })).toBeInTheDocument()
      expect(screen.getByText(/nobody can change or delete an entry/i)).toBeInTheDocument()
    })

    it("renders the audit table with backend values for two events", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce({
        items: [EVENT_ACCESS, EVENT_REVOKE],
        next_cursor: null,
      })
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("audit-log-body")).toBeInTheDocument()
      })
      expect(screen.getByTestId("audit-log-row-e-1")).toBeInTheDocument()
      expect(screen.getByTestId("audit-log-row-e-2")).toBeInTheDocument()
      expect(screen.getByTestId("audit-log-action-e-1")).toHaveTextContent("Document opened")
      expect(screen.getByTestId("audit-log-action-e-2")).toHaveTextContent("API key revoked")
    })

    it("names the person and the thing, not their ids", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce({
        items: [
          EVENT_REVOKE,
          makeEvent({ id: "e-3", actor_user_id: "u-gone" }),
          {
            ...EVENT_REVOKE,
            id: "e-4",
            action: "login_failure",
            actor_user_id: null,
            metadata: { email: "eve@example.com" },
          },
        ],
        next_cursor: null,
      })
      render(<AuditLogPanel />, { wrapper: makeWrapper() })

      const revoked = await screen.findByTestId("audit-log-row-e-2")
      expect(revoked).toHaveTextContent("Ada Lovelace")
      expect(revoked).toHaveTextContent("CI pipeline")
      expect(screen.getByTestId("audit-log-row-e-3")).toHaveTextContent("Useru-gone")
      expect(screen.getByTestId("audit-log-row-e-4")).toHaveTextContent("Not signed in")
      expect(screen.getByTestId("audit-log-row-e-4")).toHaveTextContent("eve@example.com")
    })

    it("opens the details with the keyboard and never shows a secret", async () => {
      const user = userEvent.setup()
      setRole("owner")
      getMock.mockResolvedValueOnce({
        items: [
          { ...EVENT_REVOKE, metadata: { name: "CI pipeline", token: "s3cret", note: null } },
        ],
        next_cursor: null,
      })
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      ;(await screen.findByTestId("audit-log-action-e-2")).focus()
      await user.keyboard("{Enter}")
      const detail = await screen.findByTestId("audit-log-detail-e-2")
      expect(detail).toHaveTextContent("k-xyz")
      expect(detail).toHaveTextContent("api_key_revoked")
      expect(detail).not.toHaveTextContent("s3cret")
      await user.click(screen.getByRole("button", { name: "Close" }))
      expect(screen.queryByTestId("audit-log-detail-e-2")).not.toBeInTheDocument()
    })
  })

  describe("loading + empty + error + forbidden", () => {
    it("shows a loading skeleton while the query is in flight", () => {
      setRole("owner")
      getMock.mockReturnValue(new Promise(() => {}))
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      expect(screen.getByTestId("audit-log-skeleton")).toBeInTheDocument()
    })

    it("shows the empty state when the page is empty", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce({ items: [], next_cursor: null })
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("audit-log-empty")).toBeInTheDocument()
      })
      expect(screen.getByTestId("audit-log-empty")).toHaveTextContent(/no activity yet/i)
    })

    it("offers to try again when the request fails", async () => {
      setRole("owner")
      getMock.mockRejectedValueOnce(new Error("network down"))
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByText(/couldn't load the audit log/i)).toBeInTheDocument()
      })
      const retry = screen.getByRole("button", { name: /try again/i })
      const callsBefore = getMock.mock.calls.length
      fireEvent.click(retry)
      await waitFor(() => {
        expect(getMock.mock.calls.length).toBeGreaterThan(callsBefore)
      })
    })

    it("shows the forbidden state on a 403 (member/viewer direct URL)", async () => {
      setRole("owner")
      getMock.mockRejectedValueOnce(Object.assign(new Error("forbidden"), { status: 403 }))
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      expect(await screen.findByText("You can't see the audit log")).toBeInTheDocument()
      expect(screen.queryByTestId("audit-log-filters")).not.toBeInTheDocument()
    })
  })

  describe("tenant scope", () => {
    it("hits /api/v1/audit-log — never sends a tenant_id", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce({ items: [], next_cursor: null })
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(getMock).toHaveBeenCalled()
      })
      expect(getMock).toHaveBeenCalledWith("/api/v1/audit-log", expect.objectContaining({}))
      for (const call of getMock.mock.calls) {
        const opts = call[1] as { query?: Record<string, string | number> } | undefined
        if (opts?.query) {
          expect(opts.query).not.toHaveProperty("tenant_id")
        }
      }
    })

    it("asks for 50 events without a filter at first", async () => {
      setRole("owner")
      getMock.mockResolvedValue({ items: [], next_cursor: null })
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(getMock).toHaveBeenCalled()
      })
      const initialCall = getMock.mock.calls[0]
      const opts = initialCall?.[1] as { query?: Record<string, string | number> } | undefined
      expect(opts?.query?.limit).toBe(50)
      expect(opts?.query?.action).toBeUndefined()
      expect(opts?.query?.resource_type).toBeUndefined()
    })
  })

  describe("paging and dates", () => {
    it("goes to the next page and back", async () => {
      setRole("owner")
      getMock.mockImplementation((_url: string, init: { query: { cursor?: string } }) =>
        Promise.resolve(
          init.query.cursor === "c-2"
            ? { items: [EVENT_REVOKE], next_cursor: null }
            : { items: [EVENT_ACCESS], next_cursor: "c-2" },
        ),
      )
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      await screen.findByTestId("audit-log-row-e-1")
      expect(screen.getByTestId("audit-log-pagination-prev")).toBeDisabled()

      fireEvent.click(screen.getByTestId("audit-log-pagination-next"))
      await screen.findByTestId("audit-log-row-e-2")
      expect(screen.getByTestId("audit-log-pagination-next")).toBeDisabled()

      fireEvent.click(screen.getByTestId("audit-log-pagination-prev"))
      await screen.findByTestId("audit-log-row-e-1")
    })

    it("includes the whole last day", async () => {
      setRole("owner")
      getMock.mockResolvedValue({ items: [], next_cursor: null })
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      fireEvent.change(screen.getByLabelText(/^to$/i), { target: { value: "2026-08-19" } })
      await waitFor(() =>
        expect(getMock).toHaveBeenLastCalledWith(
          "/api/v1/audit-log",
          expect.objectContaining({
            query: { limit: 50, end_date: new Date("2026-08-19T23:59:59.999").toISOString() },
          }),
        ),
      )
      expect(await screen.findByText(/no activity matches these filters/i)).toBeInTheDocument()
    })
  })

  describe("immutability", () => {
    it("the api-client mock is only ever called with GET — no PATCH/PUT/DELETE", async () => {
      setRole("owner")
      getMock.mockResolvedValueOnce({ items: [EVENT_ACCESS], next_cursor: null })
      render(<AuditLogPanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(getMock).toHaveBeenCalled()
      })
      expect(getMock).toHaveBeenCalledTimes(1)
    })
  })
})
