/** The usage page: the cost first, then the breakdown and the history. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { UsagePanel } from "@/components/settings/usage/usage-panel"
import { useAuthStore } from "@/lib/auth/store"

const getMock = vi.fn()

vi.mock("@/lib/auth/api-client", () => ({
  getApiClient: () => ({ get: getMock, post: vi.fn(), delete: vi.fn() }),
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

const SUMMARY = {
  period: { from: "2026-08-01T00:00:00Z", to: "2026-08-31T23:59:59Z" },
  requests: 1280,
  embedding_tokens: 48_200,
  completion_input_tokens: 12_400,
  completion_output_tokens: 19_000,
  rerank_units: 4_600,
  estimated_cost_usd: 4.82,
}

const AGGREGATE = {
  tenant_id: "t-1",
  period_start: "2026-08-01T00:00:00Z",
  period_end: "2026-08-31T23:59:59Z",
  total_cost_usd: 4.82,
  by_event: {
    embedding: { tokens: 48_200, cost_usd: 0.24 },
    completion: { tokens: 31_400, cost_usd: 4.5 },
    rerank: { candidates: 4_600, cost_usd: 0.08 },
  },
}

const EVENTS = {
  items: [
    {
      id: "e-1",
      event_type: "completion",
      units: 2_400,
      unit_type: "tokens",
      cost_usd: 0.18,
      provider: "openai",
      model: "gpt-4o-mini",
      resource_id: null,
      input_tokens: 1_800,
      output_tokens: 600,
      total_tokens: 2_400,
      pricing_version: null,
      created_at: "2026-08-19T10:30:00Z",
    },
    {
      id: "e-2",
      event_type: "embedding",
      units: 8_200,
      unit_type: "tokens",
      cost_usd: 0.04,
      provider: "nvidia",
      model: "nv-embed",
      resource_id: "d-1",
      input_tokens: 8_200,
      output_tokens: 0,
      total_tokens: 8_200,
      pricing_version: null,
      created_at: "2026-08-19T09:15:00Z",
    },
  ],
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

describe("UsagePanel", () => {
  describe("rendering", () => {
    it("shows the cost, the calls and the tokens of the period", async () => {
      setRole("owner")
      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce(EVENTS)
      render(<UsagePanel />, { wrapper: makeWrapper() })

      expect(screen.getByRole("heading", { level: 1, name: "Usage" })).toBeInTheDocument()
      await waitFor(() => {
        expect(screen.getByTestId("usage-stat-requests")).toHaveTextContent("1,280")
      })
      expect(screen.getByText("Model calls")).toBeInTheDocument()
      // 48,200 + 12,400 + 19,000
      expect(screen.getByTestId("usage-stat-tokens")).toHaveTextContent("79.6K")
      expect(screen.getByTestId("usage-stat-cost")).toHaveTextContent("$4.82")
      // The period is in UTC, in every time zone of the reader.
      expect(screen.getByTestId("usage-stat-period")).toHaveTextContent(/Aug 1\D+31, 2026/)
    })

    it("preserves small-cost precision: $0.0042 does NOT silently become $0.00", async () => {
      setRole("owner")
      const tiny = {
        ...SUMMARY,
        estimated_cost_usd: 0.0042,
      }
      getMock
        .mockResolvedValueOnce(tiny)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-stat-cost")).toHaveTextContent("$0.0042")
      })
    })

    it("formats $0.00 exactly (not '—')", async () => {
      setRole("owner")
      const zero = { ...SUMMARY, estimated_cost_usd: 0 }
      getMock
        .mockResolvedValueOnce(zero)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-stat-cost")).toHaveTextContent("$0.00")
      })
    })

    it("formats $1.25 with 2 decimal places (>= $1 path)", async () => {
      setRole("owner")
      const mid = { ...SUMMARY, estimated_cost_usd: 1.25 }
      getMock
        .mockResolvedValueOnce(mid)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-stat-cost")).toHaveTextContent("$1.25")
      })
    })

    it("formats $125.90 with 2 decimal places (>= $1 path)", async () => {
      setRole("owner")
      const big = { ...SUMMARY, estimated_cost_usd: 125.9 }
      getMock
        .mockResolvedValueOnce(big)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-stat-cost")).toHaveTextContent("$125.90")
      })
    })
  })

  describe("breakdown section", () => {
    it("renders one row per event type with friendly labels", async () => {
      setRole("owner")
      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-breakdown")).toBeInTheDocument()
      })
      expect(screen.getByTestId("usage-breakdown-label-embedding")).toHaveTextContent(
        "Reading documents and questions",
      )
      expect(screen.getByTestId("usage-breakdown-label-completion")).toHaveTextContent(
        "Answers and agents",
      )
    })

    it("shows the share of the cost, and leaves it out when nothing cost anything", async () => {
      setRole("owner")
      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce({ items: [] })
      const { unmount } = render(<UsagePanel />, { wrapper: makeWrapper() })
      expect(await screen.findByTestId("usage-breakdown-row-completion")).toHaveTextContent(
        /31,400 tokens93%\$4\.50/,
      )
      unmount()

      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce({
          ...AGGREGATE,
          total_cost_usd: 0,
          by_event: { completion: { tokens: 31_400, cost_usd: 0 } },
        })
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      expect(await screen.findByTestId("usage-breakdown-row-completion")).toHaveTextContent(
        /31,400 tokens\$0\.00/,
      )
    })

    it("sorts rows in the priority order: embedding → completion → rerank → storage → request → alpha", async () => {
      setRole("owner")
      const unordered = {
        ...AGGREGATE,
        by_event: {
          rerank: { candidates: 100, cost_usd: 0.1 },
          storage: { units: 1, cost_usd: 0.05 },
          completion: { tokens: 200, cost_usd: 0.2 },
          embedding: { tokens: 300, cost_usd: 0.3 },
        },
      }
      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce(unordered)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-breakdown")).toBeInTheDocument()
      })
      const list = screen.getByTestId("usage-breakdown-list")
      const items = Array.from(list.querySelectorAll("tr"))
      const order = items.map((el) =>
        el.getAttribute("data-testid")?.replace("usage-breakdown-row-", ""),
      )
      expect(order).toEqual(["embedding", "completion", "rerank", "storage"])
    })

    it("does not crash on an unknown event type the backend may add in the future", async () => {
      setRole("owner")
      const future = {
        ...AGGREGATE,
        by_event: {
          embedding: { tokens: 100, cost_usd: 0.01 },
          future_event_type: { units: 50, cost_usd: 0.02 },
        },
      }
      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce(future)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-breakdown-row-future_event_type")).toBeInTheDocument()
      })
      expect(screen.getByTestId("usage-breakdown-label-future_event_type")).toHaveTextContent(
        "future_event_type",
      )
    })
  })

  describe("history section", () => {
    it("renders the events table with newest first", async () => {
      setRole("owner")
      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce(EVENTS)
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-history")).toBeInTheDocument()
      })
      expect(screen.getByTestId("usage-history-row-e-1")).toBeInTheDocument()
      expect(screen.getByTestId("usage-history-row-e-2")).toBeInTheDocument()
      expect(screen.getByTestId("usage-history-cost-e-1")).toHaveTextContent("$0.18")
      expect(screen.getByTestId("usage-history-cost-e-2")).toHaveTextContent("$0.04")
    })

    it("displays provider + model subtitle when present", async () => {
      setRole("owner")
      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce(EVENTS)
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-history-row-e-1")).toBeInTheDocument()
      })
      const row = screen.getByTestId("usage-history-row-e-1")
      expect(row.textContent).toMatch(/openai/i)
      expect(row.textContent).toMatch(/gpt-4o-mini/i)
    })
  })

  it.each(["member", "viewer"] as const)("does not ask for the history as a %s", async (role) => {
    setRole(role)
    getMock.mockResolvedValueOnce(SUMMARY).mockResolvedValueOnce(AGGREGATE)
    render(<UsagePanel />, { wrapper: makeWrapper() })
    await waitFor(() => expect(screen.getByTestId("usage-breakdown")).toBeInTheDocument())
    expect(getMock).toHaveBeenCalledTimes(2)
    expect(screen.queryByTestId("usage-history")).not.toBeInTheDocument()
  })

  describe("loading + error + empty states", () => {
    it("shows a loading skeleton while the queries are in flight", () => {
      setRole("owner")
      getMock.mockReturnValue(new Promise(() => {}))
      render(<UsagePanel />, { wrapper: makeWrapper() })
      expect(screen.getByTestId("usage-summary-skeleton")).toBeInTheDocument()
      expect(screen.getByTestId("usage-breakdown-skeleton")).toBeInTheDocument()
      expect(screen.getByTestId("usage-history-skeleton")).toBeInTheDocument()
    })

    it("offers to try again on the summary when the request fails", async () => {
      setRole("owner")
      getMock
        .mockRejectedValueOnce(new Error("network down"))
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByText(/couldn't load the usage$/i)).toBeInTheDocument()
      })
      const retryButtons = screen.getAllByRole("button", { name: /try again/i })
      expect(retryButtons.length).toBeGreaterThanOrEqual(1)
    })

    it("trying again on the summary triggers refetch (not window.location.reload)", async () => {
      setRole("owner")
      getMock.mockRejectedValue(new Error("network down"))
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByText(/couldn't load the usage$/i)).toBeInTheDocument()
      })
      const callsBefore = getMock.mock.calls.length
      const retryButtons = screen.getAllByRole("button", { name: /try again/i })
      const summaryRetry = retryButtons[0]!
      fireEvent.click(summaryRetry)
      await waitFor(() => {
        expect(getMock.mock.calls.length).toBeGreaterThan(callsBefore)
      })
    })

    it("shows the empty breakdown state when by_event is empty", async () => {
      setRole("owner")
      const emptyAggregate = { ...AGGREGATE, by_event: {} }
      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce(emptyAggregate)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-breakdown-empty")).toBeInTheDocument()
      })
      expect(screen.getByTestId("usage-breakdown-empty")).toHaveTextContent(/no usage yet/i)
    })

    it("shows the empty history state when the events list is empty", async () => {
      setRole("owner")
      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(screen.getByTestId("usage-history-empty")).toBeInTheDocument()
      })
      expect(screen.getByTestId("usage-history-empty")).toHaveTextContent(/no calls yet/i)
    })
  })

  describe("tenant scope", () => {
    it("hits the /me/tenant-scoped endpoints — never sends a tenant_id", async () => {
      setRole("owner")
      getMock
        .mockResolvedValueOnce(SUMMARY)
        .mockResolvedValueOnce(AGGREGATE)
        .mockResolvedValueOnce({ items: [] })
      render(<UsagePanel />, { wrapper: makeWrapper() })
      await waitFor(() => {
        expect(getMock).toHaveBeenCalled()
      })
      expect(getMock).toHaveBeenCalledWith(
        "/api/v1/tenants/me/usage/summary",
        expect.objectContaining({}),
      )
      expect(getMock).toHaveBeenCalledWith("/api/v1/tenants/me/usage", expect.objectContaining({}))
      expect(getMock).toHaveBeenCalledWith("/api/v1/usage/events", expect.objectContaining({}))
      for (const call of getMock.mock.calls) {
        const opts = call[1] ?? {}
        if ("query" in opts && opts.query) {
          expect(opts.query).not.toHaveProperty("tenant_id")
        }
      }
    })
  })
})
