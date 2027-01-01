/** How to connect an AI client over MCP, and what it can do then. */

"use client"

import Link from "next/link"
import { useState } from "react"

import { apiConfig } from "@cortex/config"
import { Button, PageHeader, Section } from "@cortex/ui"

import { useCurrentUserRole } from "@/hooks/auth/useCurrentUserRole"
import { MCP_TOOLS } from "@/services/mcp"

import { GenerateApiKeyModal } from "../api-keys/generate-api-key-modal"
import { CopyField } from "../copy-field"

const ADDRESS = apiConfig.paths.mcpJsonRpcUrl(apiConfig.mcpUrl)

const CONFIGURATION = JSON.stringify(
  {
    mcpServers: {
      cortex: { type: "http", url: ADDRESS, headers: { "X-API-Key": "YOUR_KEY" } },
    },
  },
  null,
  2,
)

export function McpPanel() {
  const role = useCurrentUserRole()
  const mayCreateKey = role === "owner" || role === "admin"
  const [createOpen, setCreateOpen] = useState(false)

  return (
    <div data-testid="mcp-panel" className="space-y-8">
      <PageHeader
        title="MCP"
        description="Connect an AI client, such as Claude, so that it can search this workspace and answer from its documents."
        actions={
          mayCreateKey ? (
            <Button onClick={() => setCreateOpen(true)} data-testid="mcp-generate-button">
              Create key
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="min-w-0 space-y-10">
          <Section title="Address">
            <CopyField label="Address" value={ADDRESS} data-testid="mcp-endpoint" />
          </Section>

          <Section
            title="Client configuration"
            description={
              <>
                Put your API key in place of <code className="font-mono text-xs">YOUR_KEY</code>.
                This is the format of <code className="font-mono text-xs">.mcp.json</code> in Claude
                Code. Another client may ask for the address and the header in its own form.
              </>
            }
          >
            <CopyField label="Client configuration" value={CONFIGURATION} />
          </Section>

          <Section
            title="Tools"
            description="What a client can do. A key that you create here may use every tool."
          >
            <ul
              data-testid="mcp-tool-list"
              className="divide-y divide-divider border-t border-divider"
            >
              {MCP_TOOLS.map((tool) => (
                <li
                  key={tool.name}
                  data-testid={`mcp-tool-${tool.name}`}
                  className="grid gap-x-6 gap-y-1 py-3 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]"
                >
                  <code className="font-mono text-[0.8125rem] leading-5">{tool.name}</code>
                  <div className="text-muted-foreground">
                    <p>{tool.description}</p>
                    {tool.needsMember ? (
                      <p className="mt-0.5 text-xs text-foreground">Needs the member role.</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <Section title="Access">
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              The key decides what a client sees: only this workspace, whatever the client asks for.
            </p>
            <p>
              A key that may only read documents acts as a viewer. A key that may also change them
              acts as a member.
            </p>
            <p>
              {mayCreateKey
                ? "See, and revoke, every key under "
                : "Ask an owner or admin for a key. They find them under "}
              <Link
                href={"/app/settings/api-keys" as never}
                className="rounded-sm text-brand-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                API keys
              </Link>
              .
            </p>
          </div>
        </Section>
      </div>

      <GenerateApiKeyModal open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  )
}
