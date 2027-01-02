/** The API keys of the workspace: what each may do, when it was used, and how to end it. */

"use client"

import { useState } from "react"

import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@cortex/ui"

import { useApiKeys } from "@/hooks/api-keys"
import { useCurrentUserRole } from "@/hooks/auth/useCurrentUserRole"
import { formatDate, formatRelative } from "@/lib/utils/format"
import type { ApiKey } from "@/services/api-keys"

import { LoadError, RowsSkeleton } from "../load-states"
import { GenerateApiKeyModal } from "./generate-api-key-modal"
import { RevokeApiKeyConfirm } from "./revoke-api-key-confirm"

/** The scopes of a key in words. */
function accessOf(scopes: ReadonlyArray<string>): string {
  const read = scopes.includes("documents:read")
  const write = scopes.includes("documents:write")
  if (read && write) return "Read and change documents"
  if (read) return "Read documents"
  if (write) return "Change documents"
  return "Nothing"
}

export function ApiKeysPanel() {
  const role = useCurrentUserRole()
  const mayManage = role === "owner" || role === "admin"
  const { data, isLoading, isLoadingError, error, refetch } = useApiKeys()
  const [createOpen, setCreateOpen] = useState(false)
  const [revoking, setRevoking] = useState<ApiKey | null>(null)

  return (
    <div data-testid="api-keys-panel" className="space-y-6">
      <PageHeader
        title="API keys"
        description="A key lets a program or an AI client work with the documents of this workspace."
        actions={
          mayManage ? (
            <Button onClick={() => setCreateOpen(true)} data-testid="api-keys-generate-button">
              Create key
            </Button>
          ) : undefined
        }
      />

      {isLoadingError ? (
        <LoadError
          what="the API keys"
          error={error}
          onRetry={refetch}
          forbidden="Members, admins and owners can. Ask an admin for another role if you need it."
        />
      ) : isLoading || !data ? (
        <RowsSkeleton what="API keys" data-testid="api-keys-panel-skeleton" />
      ) : data.length === 0 ? (
        <EmptyState
          icon="KeyRound"
          title="No API keys yet"
          description={
            mayManage
              ? "Create one to use Cortex from a program, or from an AI client over MCP."
              : "An owner or admin can create one."
          }
          actionLabel={mayManage ? "Create key" : undefined}
          onAction={() => setCreateOpen(true)}
          data-testid="api-keys-panel-empty"
        />
      ) : (
        <div className="glass rounded-2xl px-5 py-3 sm:px-6">
          <Table data-testid="api-keys-table">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-0">Name</TableHead>
                <TableHead className="hidden sm:table-cell">May do</TableHead>
                <TableHead>Last used</TableHead>
                <TableHead className="hidden md:table-cell">Created</TableHead>
                <TableHead className="pr-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((key) => (
                <TableRow key={key.id} data-testid={`api-key-row-${key.id}`}>
                  <TableCell className="min-w-32 pl-0">
                    <p className="font-medium [overflow-wrap:anywhere]">{key.name}</p>
                    <p className="text-xs text-muted-foreground sm:hidden">
                      {accessOf(key.scopes)}
                    </p>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{accessOf(key.scopes)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {key.last_used_at ? formatRelative(key.last_used_at) : "Never"}
                  </TableCell>
                  <TableCell className="tabular hidden whitespace-nowrap text-muted-foreground md:table-cell">
                    {formatDate(key.created_at)}
                  </TableCell>
                  <TableCell align="right" className="pr-0">
                    {key.revoked_at ? (
                      <Badge data-testid={`api-key-status-${key.id}`}>Revoked</Badge>
                    ) : mayManage ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setRevoking(key)}
                        aria-label={`Revoke ${key.name}`}
                        data-testid={`api-key-revoke-${key.id}`}
                      >
                        Revoke
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <GenerateApiKeyModal open={createOpen} onOpenChange={setCreateOpen} />
      {revoking ? (
        <RevokeApiKeyConfirm apiKey={revoking} onClose={() => setRevoking(null)} />
      ) : null}
    </div>
  )
}
