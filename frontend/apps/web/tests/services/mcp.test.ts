/** The list of MCP tools and the endpoint shown on the settings page. */

import { describe, expect, it } from "vitest"

import { apiConfig } from "@cortex/config"

import { MCP_TOOLS } from "@/services/mcp"

describe("MCP_TOOLS", () => {
  it("lists the 8 tools of the backend, in its order", () => {
    expect(MCP_TOOLS.map((t) => t.name)).toEqual([
      "search_documents",
      "ask_knowledge_base",
      "list_documents",
      "get_document",
      "upload_document",
      "graph_search",
      "run_agent",
      "get_agent_run",
    ])
  })

  it("marks the two tools that viewers cannot use", () => {
    expect(MCP_TOOLS.filter((t) => t.needsMember).map((t) => t.name)).toEqual([
      "upload_document",
      "run_agent",
    ])
  })
})

describe("MCP endpoint URL (no hardcoded hostnames)", () => {
  it("is composed from apiConfig.mcpUrl + the JSON-RPC path", () => {
    const url = apiConfig.paths.mcpJsonRpcUrl(apiConfig.mcpUrl)
    // The host comes from the environment, so only check the path.
    expect(url).toMatch(/\/api\/v1\/mcp$/)
    expect(url).toContain(apiConfig.mcpUrl.replace(/\/$/, ""))
  })

  it("is NOT hardcoded — the path is the documented JSON-RPC endpoint", () => {
    expect(apiConfig.paths.mcpJsonRpc).toBe("/api/v1/mcp")
  })
})
