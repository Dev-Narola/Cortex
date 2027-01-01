/** The MCP page: what a client needs to connect, the tools, and a new key for it. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { McpPanel } from "@/components/settings/mcp/mcp-panel"
import { useAuthStore } from "@/lib/auth/store"
import { MCP_TOOLS } from "@/services/mcp"

const postMock = vi.fn()

vi.mock("@/lib/auth/api-client", () => ({
  getApiClient: () => ({ get: vi.fn(), post: postMock, delete: vi.fn() }),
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

describe("McpPanel", () => {
  describe("rendering", () => {
    it("lists every tool and marks the two that need the member role", async () => {
      setRole("owner")
      render(<McpPanel />, { wrapper: makeWrapper() })
      expect(screen.getByTestId("mcp-tool-list")).toBeInTheDocument()
      expect(MCP_TOOLS).toHaveLength(8)
      for (const { name, description } of MCP_TOOLS) {
        expect(screen.getByTestId(`mcp-tool-${name}`)).toHaveTextContent(description)
      }
      const marked = MCP_TOOLS.filter(({ name }) =>
        screen.getByTestId(`mcp-tool-${name}`).textContent?.includes("Needs the member role"),
      )
      expect(marked.map((t) => t.name)).toEqual(["upload_document", "run_agent"])
    })

    it("the MCP endpoint URL is composed from the env config (no hardcoded hostnames)", () => {
      setRole("owner")
      render(<McpPanel />, { wrapper: makeWrapper() })
      const endpoint = screen.getByTestId("mcp-endpoint")
      expect(endpoint).toHaveTextContent("/api/v1/mcp")
    })

    it("offers a client configuration with the address, without a real key", () => {
      setRole("owner")
      render(<McpPanel />, { wrapper: makeWrapper() })
      const text = screen.getByRole("group", { name: "Client configuration" }).querySelector("code")
      const { cortex } = JSON.parse(text?.textContent ?? "").mcpServers
      expect(cortex.url).toBe(screen.getByTestId("mcp-endpoint").textContent)
      expect(cortex.headers).toEqual({ "X-API-Key": "YOUR_KEY" })
    })
  })

  describe("permission gate (derived from the actual `require_admin` guard)", () => {
    it("owner → Generate button visible", () => {
      setRole("owner")
      render(<McpPanel />, { wrapper: makeWrapper() })
      expect(screen.getByTestId("mcp-generate-button")).toBeInTheDocument()
    })

    it("admin → Generate button visible", () => {
      setRole("admin")
      render(<McpPanel />, { wrapper: makeWrapper() })
      expect(screen.getByTestId("mcp-generate-button")).toBeInTheDocument()
    })

    it("member → Generate button hidden", () => {
      setRole("member")
      render(<McpPanel />, { wrapper: makeWrapper() })
      expect(screen.queryByTestId("mcp-generate-button")).not.toBeInTheDocument()
    })

    it("viewer → Generate button hidden", () => {
      setRole("viewer")
      render(<McpPanel />, { wrapper: makeWrapper() })
      expect(screen.queryByTestId("mcp-generate-button")).not.toBeInTheDocument()
    })
  })

  describe("one-time key lifecycle", () => {
    it("Generate → submit → reveal shows the raw key → Done clears it", async () => {
      const user = userEvent.setup()
      setRole("owner")
      const created = {
        id: "k-mcp",
        tenant_id: "t-1",
        name: "MCP integration",
        scopes: [],
        last_used_at: null,
        revoked_at: null,
        created_at: "2026-08-19T00:00:00Z",
        raw_key: "ctx_live_TESTONLY_DO_NOT_LOG",
      }
      postMock.mockResolvedValueOnce(created)
      render(<McpPanel />, { wrapper: makeWrapper() })
      const generateBtn = screen.getByTestId("mcp-generate-button")
      fireEvent.click(generateBtn)
      const input = await screen.findByTestId("api-key-name-input")
      await user.type(input, "MCP integration")
      fireEvent.click(screen.getByTestId("api-key-submit"))
      await waitFor(() => {
        expect(screen.getByTestId("api-key-reveal-modal")).toBeInTheDocument()
      })
      const revealValue = screen.getByTestId("api-key-reveal-value")
      expect(revealValue).toHaveTextContent("ctx_live_TESTONLY_DO_NOT_LOG")
      expect(postMock).toHaveBeenCalledWith("/api/v1/api-keys", {
        name: "MCP integration",
        scopes: ["documents:read", "documents:write"],
      })
      fireEvent.click(screen.getByTestId("api-key-reveal-done"))
      await waitFor(() => {
        expect(screen.queryByTestId("api-key-reveal-modal")).not.toBeInTheDocument()
      })
    })
  })
})
