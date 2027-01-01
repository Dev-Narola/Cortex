/**
 * The start page: ask first, then what happened last, with the facts of the workspace in the
 * margin. Every number comes from the API. Each part loads and fails on its own, and a part that
 * failed says so instead of showing zero.
 */

"use client"

import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { type ReactNode, useState } from "react"

import { Button, Section, Skeleton } from "@cortex/ui"

import { MessageInput } from "@/components/chat/MessageInput"
import { DocumentStatusBadge } from "@/components/documents/DocumentStatusBadge"
import { useAuditLog } from "@/hooks/audit"
import { useConversations, useStartConversation } from "@/hooks/chat"
import { useDocuments } from "@/hooks/documents"
import { useUsageSummary } from "@/hooks/usage"
import { checkHealth } from "@/lib/api/health"
import { useAuthStore } from "@/lib/auth/store"
import { formatCost, formatRelative } from "@/lib/utils/format"
import { actionLabel } from "@/services/audit"

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 })

function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button variant="link" size="sm" asChild className="h-auto px-0">
      <Link href={href as never}>{children}</Link>
    </Button>
  )
}

/** The newest rows of a list, or why there are none. */
function Rows<T>({
  query,
  what,
  empty,
  children,
}: {
  query: { data?: { items: ReadonlyArray<T> }; isLoading?: boolean; isLoadingError?: boolean }
  what: string
  empty: string
  children: (item: T) => ReactNode
}) {
  if (query.isLoading) {
    return (
      <output className="block space-y-3" aria-label={`Loading ${what}`}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} size="h-5 w-full" />
        ))}
      </output>
    )
  }
  if (query.isLoadingError) {
    return (
      <p className="text-sm text-muted-foreground">Couldn't load {what}. Refresh to try again.</p>
    )
  }
  const items = query.data?.items ?? []
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  return <ul className="divide-y divide-divider border-y border-divider">{items.map(children)}</ul>
}

const ROW = "flex min-h-11 items-center gap-4 py-2 text-sm"

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular text-right text-foreground">{children}</dd>
    </div>
  )
}

export function DashboardView() {
  const user = useAuthStore((s) => s.user)
  const isAdmin = user?.role === "owner" || user?.role === "admin"
  const canUpload = user?.role !== "viewer"

  const [question, setQuestion] = useState("")
  const { start, isPending } = useStartConversation()

  // Exact counts: `?status=` narrows `total`, so limit=1 is enough.
  const docs = useDocuments({ limit: 5 })
  const indexedQ = useDocuments({ limit: 1, status: "indexed" })
  const failedQ = useDocuments({ limit: 1, status: "failed" })
  const conversations = useConversations(5)
  const usage = useUsageSummary()
  const audit = useAuditLog({ limit: 5 }, isAdmin)
  const health = useQuery({
    queryKey: ["health", "ready"],
    queryFn: ({ signal }) => checkHealth({ signal }),
    refetchInterval: 60_000,
  })

  const total = docs.data?.total
  const indexed = indexedQ.data?.total
  const failed = failedQ.data?.total
  const countsFailed = docs.isLoadingError || indexedQ.isLoadingError || failedQ.isLoadingError
  const u = usage.data

  return (
    <div className="grid max-w-5xl gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex min-w-0 flex-col gap-10">
        <section aria-labelledby="ask">
          <h1 id="ask" className="text-2xl font-semibold tracking-tight sm:text-3xl">
            What do you want to know?
          </h1>
          <p className="mt-2 mb-5 text-muted-foreground">
            {indexed === 0
              ? `No document is ready yet, so an answer would have no sources.${canUpload ? " Upload one first." : ""}`
              : "Cortex answers from your documents and shows the passages it used."}
          </p>
          <MessageInput
            value={question}
            onChange={setQuestion}
            onSubmit={(value) => void start(value)}
            disabled={isPending}
          />
        </section>

        {total === 0 && canUpload ? (
          <Section
            title="Add your first document"
            description="Upload a PDF, Word, Markdown or text file, or import a web page. Cortex can answer from it a few minutes later."
            actions={
              <Button asChild>
                <Link href={"/app/documents?upload=1" as never}>Upload a document</Link>
              </Button>
            }
          />
        ) : null}

        <Section title="Recent conversations" actions={<More href="/chat">New conversation</More>}>
          <Rows
            query={conversations}
            what="conversations"
            empty="No conversations yet. Ask your first question above."
          >
            {(c) => (
              <li key={c.id}>
                <Link
                  href={`/chat/${c.id}` as never}
                  className={`${ROW} group rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  <span className="min-w-0 flex-1 truncate font-medium group-hover:text-brand-ink">
                    {c.title || "Untitled"}
                  </span>
                  <span className="shrink-0 text-xs text-faint">{formatRelative(c.updatedAt)}</span>
                </Link>
              </li>
            )}
          </Rows>
        </Section>

        <Section
          title="Recent documents"
          actions={<More href="/app/documents">All documents</More>}
        >
          <Rows query={docs} what="documents" empty="No documents yet.">
            {(d) => (
              <li key={d.id} className={ROW}>
                <span className="min-w-0 flex-1 truncate" title={d.title}>
                  {d.title}
                </span>
                <DocumentStatusBadge status={d.status} />
              </li>
            )}
          </Rows>
        </Section>

        {isAdmin ? (
          <Section
            title="Recent activity"
            actions={<More href="/app/settings/audit-log">Audit log</More>}
          >
            <Rows query={audit} what="activity" empty="Nothing recorded yet.">
              {(e) => (
                <li key={e.id} className={ROW}>
                  <span className="min-w-0 flex-1 truncate">{actionLabel(e.action)}</span>
                  <span className="shrink-0 text-xs text-faint">
                    {formatRelative(e.created_at)}
                  </span>
                </li>
              )}
            </Rows>
          </Section>
        ) : null}
      </div>

      <aside aria-label="Workspace facts" className="flex flex-col gap-8 text-sm">
        <Section title="Documents">
          {countsFailed ? (
            <p className="text-muted-foreground">Unavailable</p>
          ) : total === undefined || indexed === undefined || failed === undefined ? (
            <Skeleton size="h-16 w-full" />
          ) : (
            <div>
              <p className="text-3xl font-semibold tracking-tight">{compact.format(indexed)}</p>
              <p className="mb-3 text-muted-foreground">
                of {compact.format(total)} can be searched
              </p>
              <dl className="divide-y divide-divider border-t border-divider">
                <Fact label="In progress">
                  {compact.format(Math.max(0, total - indexed - failed))}
                </Fact>
                <Fact label="Failed">
                  {failed > 0 ? (
                    <Link
                      href={"/app/documents" as never}
                      className="font-medium text-error underline underline-offset-4"
                    >
                      {compact.format(failed)}
                    </Link>
                  ) : (
                    "0"
                  )}
                </Fact>
              </dl>
            </div>
          )}
        </Section>

        <Section title="This month" actions={<More href="/app/settings/usage">Usage</More>}>
          {usage.isLoadingError ? (
            <p className="text-muted-foreground">Unavailable</p>
          ) : u ? (
            <dl className="divide-y divide-divider">
              <Fact label="Estimated cost">{formatCost(u.estimated_cost_usd)}</Fact>
              <Fact label="Model calls">{compact.format(u.requests)}</Fact>
              <Fact label="Tokens">
                {compact.format(
                  u.embedding_tokens + u.completion_input_tokens + u.completion_output_tokens,
                )}
              </Fact>
            </dl>
          ) : (
            <Skeleton size="h-16 w-full" />
          )}
        </Section>

        <Section title="Server">
          <p className="flex items-center gap-2" aria-live="polite">
            <span
              aria-hidden
              className={`h-2 w-2 rounded-full ${
                health.isLoading
                  ? "bg-border-strong"
                  : health.data?.kind === "healthy"
                    ? "bg-success"
                    : health.data?.kind === "degraded"
                      ? "bg-warning"
                      : "bg-error"
              }`}
            />
            {health.isLoading
              ? "Checking…"
              : health.data?.kind === "healthy"
                ? `Ready, answers in ${health.data.latencyMs} ms`
                : health.data?.kind === "degraded"
                  ? "Partly available"
                  : "Not reachable"}
          </p>
        </Section>
      </aside>
    </div>
  )
}
