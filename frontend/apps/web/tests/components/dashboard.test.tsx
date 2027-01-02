/** The start page, with its hooks replaced. */

import { render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type Q = { data?: unknown; isLoading?: boolean; isLoadingError?: boolean }
const state: {
  docs: Record<string, Q>
  conversations: Q
  usage: Q
  audit: Q
} = { docs: {}, conversations: {}, usage: {}, audit: {} }

vi.mock("@/hooks/documents", () => ({
  useDocuments: (p: { status?: string }) => state.docs[p.status ?? "all"] ?? {},
}))
vi.mock("@/hooks/chat", () => ({
  useConversations: () => state.conversations,
  useStartConversation: () => ({ start: vi.fn(), isPending: false }),
}))
vi.mock("@/hooks/usage", () => ({ useUsageSummary: () => state.usage }))
vi.mock("@/hooks/audit", () => ({
  useAuditLog: (_: unknown, enabled: boolean) => (enabled ? state.audit : {}),
}))
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { kind: "healthy", latencyMs: 42, version: null }, isLoading: false }),
}))

import { DashboardView } from "@/app/(app)/app/dashboard/DashboardView"
import { useAuthStore } from "@/lib/auth/store"

function seed(role: "owner" | "member" | "viewer") {
  useAuthStore.setState({
    user: { id: "u1", email: "ada@acme.dev", role, tenantId: "t1" },
    tenant: { id: "t1", slug: "acme", name: "Acme Inc" },
  })
}

const doc = {
  id: "d1",
  title: "Platform guide.md",
  mime_type: "text/markdown",
  status: "indexed",
  created_at: "2026-10-18T10:00:00Z",
}

describe("DashboardView", () => {
  beforeEach(() => {
    state.docs = {
      all: { data: { items: [doc], total: 12, limit: 5, offset: 0 } },
      indexed: { data: { items: [], total: 9 } },
      failed: { data: { items: [], total: 1 } },
    }
    state.conversations = {
      data: {
        items: [
          { id: "c1", title: "How does hybrid search work?", updatedAt: "2026-10-18T09:00:00Z" },
        ],
        total: 3,
      },
    }
    state.usage = {
      data: {
        requests: 1530,
        embedding_tokens: 1000,
        completion_input_tokens: 500,
        completion_output_tokens: 500,
        rerank_units: 7,
        estimated_cost_usd: 0.42,
      },
    }
    state.audit = {
      data: {
        items: [{ id: "a1", action: "document_created", created_at: "2026-10-18T09:30:00Z" }],
      },
    }
  })
  afterEach(() => useAuthStore.getState().clear())

  it("shows the counts of the API, never placeholders", () => {
    seed("owner")
    render(<DashboardView />)
    const facts = within(screen.getByRole("complementary", { name: "Workspace facts" }))
    expect(facts.getByText("9")).toBeInTheDocument()
    expect(facts.getByText("of 12 documents")).toBeInTheDocument()
    expect(facts.getByText("2")).toBeInTheDocument() // in progress: 12 - 9 - 1 failed
    expect(facts.getByRole("link", { name: "1" })).toHaveAttribute("href", "/app/documents")
    expect(facts.getByText("1.5K")).toBeInTheDocument()
    expect(facts.getByText("$0.42")).toBeInTheDocument()
    expect(screen.getByText("Ready, answers in 42 ms")).toBeInTheDocument()
    expect(screen.getByText("Platform guide.md")).toBeInTheDocument()
    expect(screen.getByText("How does hybrid search work?")).toBeInTheDocument()
  })

  it("marks today in UTC, like the month that the numbers are for", () => {
    vi.stubEnv("TZ", "Asia/Kolkata") // already the first of February there
    vi.useFakeTimers({ now: new Date("2027-01-31T20:30:00Z"), toFake: ["Date"] })
    seed("owner")
    const { container } = render(<DashboardView />)
    vi.useRealTimers()
    vi.unstubAllEnvs()
    // Day 31 of the scale, four units for each day.
    expect(container.querySelector("path.animate-pulse")).toHaveAttribute("d", "M122 1V20")
  })

  it("marks a failed source as unavailable instead of showing zero", () => {
    seed("owner")
    state.usage = { isLoadingError: true }
    render(<DashboardView />)
    expect(screen.getByText("Unavailable")).toBeInTheDocument()
    expect(screen.queryByText("Estimated cost")).not.toBeInTheDocument()
  })

  it("asks for a first document only when there is none", () => {
    seed("member")
    state.docs.all = { data: { items: [], total: 0, limit: 5, offset: 0 } }
    render(<DashboardView />)
    expect(screen.getByRole("heading", { name: "Add your first document" })).toBeInTheDocument()
  })

  it("does not offer an upload to a viewer", () => {
    seed("viewer")
    state.docs.all = { data: { items: [], total: 0, limit: 5, offset: 0 } }
    render(<DashboardView />)
    expect(screen.queryByText(/upload/i)).not.toBeInTheDocument()
  })

  it("shows recent activity in words, to owners and admins only", () => {
    seed("owner")
    const { unmount } = render(<DashboardView />)
    expect(screen.getByText("Document added")).toBeInTheDocument()
    unmount()
    seed("member")
    render(<DashboardView />)
    expect(screen.queryByText("Recent activity")).not.toBeInTheDocument()
  })
})
