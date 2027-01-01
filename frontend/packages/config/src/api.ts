/** Addresses of the backend. */

import { publicEnv } from "./env"

export const apiConfig = {
  baseUrl: publicEnv.NEXT_PUBLIC_API_URL,
  mcpUrl: publicEnv.NEXT_PUBLIC_API_URL,

  paths: {
    mcpJsonRpc: "/api/v1/mcp",
    /** The full MCP address the user copies into a client. */
    mcpJsonRpcUrl: (mcpUrl: string) => `${mcpUrl.replace(/\/$/, "")}/api/v1/mcp`,
    tenantUsageSummary: "/api/v1/tenants/me/usage/summary",
    tenantUsage: "/api/v1/tenants/me/usage",
    usageEvents: "/api/v1/usage/events",
    auditLog: "/api/v1/audit-log",
  },
} as const
