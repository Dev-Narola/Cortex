/**
 * The start page: ask first, then the two numbers that matter in colour, then what happened
 * last. Every number comes from the API. Each part loads and fails on its own, and a part that
 * failed says so instead of showing zero.
 */

"use client"

import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { type ReactNode, useState } from "react"

import {
  Aura,
  Badge,
  Button,
  DotBrain,
  DotMeter,
  DotNumber,
  Icon,
  Rings,
  Section,
  Skeleton,
  StatusDot,
  TickScale,
  cn,
} from "@cortex/ui"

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
  return <ul className="-my-2 divide-y divide-foreground/[0.07]">{items.map(children)}</ul>
}

const ROW = "flex min-h-11 items-center gap-4 py-2 text-sm"

const CARD = "flex min-h-72 flex-col justify-between gap-6 p-5 sm:p-6"

/** The title of a colour card and the way to its page. */
function CardTop({ title, href, link }: { title: string; href: string; link: string }) {
  return (
    <div className="flex items-start justify-between gap-3 text-aura-ink">
      <h2 className="text-lg font-medium tracking-[-0.02em]">{title}</h2>
      <Link
        href={href as never}
        aria-label={link}
        className="-mt-1 -mr-1 flex h-10 w-10 items-center justify-center rounded-full bg-aura-paper/70 transition-colors hover:bg-aura-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aura-ink"
      >
        <Icon name="ArrowUpRight" size="sm" tone="current" />
      </Link>
    </div>
  )
}

/** One fact on a colour card. Its own white ground keeps small text readable. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-1.5 rounded-full bg-aura-paper/85 px-3 py-1 text-xs text-aura-ink">
      <dt>{label}</dt>
      <dd className="tabular font-semibold">{children}</dd>
    </div>
  )
}

function Unavailable() {
  return (
    <p className="self-start rounded-full bg-aura-paper/85 px-3 py-1 text-xs text-aura-ink">
      Unavailable
    </p>
  )
}

/** How many days its month has. In UTC, like the month that the numbers are for. */
function daysIn(date: Date): number {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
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

  const today = new Date()
  const server = health.isLoading ? "checking" : (health.data?.kind ?? "down")

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <section
        aria-labelledby="ask"
        className="flex items-center gap-10 pt-4 pb-6 sm:pt-8 sm:pb-10"
      >
        <div className="min-w-0 flex-1">
          <p
            className="glass mb-5 inline-flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-xs"
            aria-live="polite"
          >
            <StatusDot
              tone={
                server === "healthy"
                  ? "success"
                  : server === "degraded"
                    ? "warning"
                    : server === "checking"
                      ? "idle"
                      : "error"
              }
            />
            {server === "checking"
              ? "Checking the server…"
              : health.data?.kind === "healthy"
                ? `Ready, answers in ${health.data.latencyMs} ms`
                : server === "degraded"
                  ? "Partly available"
                  : "Not reachable"}
          </p>
          <h1
            id="ask"
            className="text-balance text-4xl leading-[1.05] tracking-[-0.045em] sm:text-6xl"
          >
            What do you want to know?
          </h1>
          <p className="mt-4 mb-6 max-w-xl text-pretty text-muted-foreground">
            {indexed === 0
              ? `No document is ready yet, so an answer would have no sources.${canUpload ? " Upload one first." : ""}`
              : "Cortex answers from your documents and shows the passages it used."}
          </p>
          <div className="max-w-3xl">
            <MessageInput
              value={question}
              onChange={setQuestion}
              onSubmit={(value) => void start(value)}
              disabled={isPending}
            />
          </div>
        </div>
        <DotBrain className="hidden w-72 shrink-0 animate-float text-foreground/35 lg:block xl:w-96" />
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

      <aside aria-label="Workspace facts" className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        <Aura tone="green" className={CARD}>
          <CardTop title="Ready to answer from" href="/app/documents" link="All documents" />
          {countsFailed ? (
            <Unavailable />
          ) : total === undefined || indexed === undefined || failed === undefined ? (
            <Skeleton size="h-16 w-32" />
          ) : (
            <>
              <div className="flex flex-col items-center gap-4">
                <DotNumber value={compact.format(indexed)} className="h-16" />
                <Badge variant="success">of {compact.format(total)} documents</Badge>
              </div>
              <div className="flex flex-col gap-4">
                <DotMeter share={total ? indexed / total : 0} />
                <dl className="flex flex-wrap gap-2">
                  <Fact label="In progress">
                    {compact.format(Math.max(0, total - indexed - failed))}
                  </Fact>
                  <Fact label="Failed">
                    {failed > 0 ? (
                      <Link
                        href={"/app/documents" as never}
                        className="underline underline-offset-2"
                      >
                        {compact.format(failed)}
                      </Link>
                    ) : (
                      "0"
                    )}
                  </Fact>
                </dl>
              </div>
            </>
          )}
        </Aura>

        <Aura tone="orange" className={CARD}>
          <CardTop title="This month" href="/app/settings/usage" link="Usage" />
          {usage.isLoadingError ? (
            <Unavailable />
          ) : u ? (
            <>
              <div className="flex flex-col items-center gap-4">
                <DotNumber value={compact.format(u.requests)} className="h-16" />
                <Badge variant="success">model calls</Badge>
              </div>
              <div className="flex flex-col gap-4">
                <TickScale count={daysIn(today)} at={today.getUTCDate()} />
                <dl className="flex flex-wrap gap-2">
                  <Fact label="Estimated cost">{formatCost(u.estimated_cost_usd)}</Fact>
                  <Fact label="Tokens">
                    {compact.format(
                      u.embedding_tokens + u.completion_input_tokens + u.completion_output_tokens,
                    )}
                  </Fact>
                </dl>
              </div>
            </>
          ) : (
            <Skeleton size="h-16 w-32" />
          )}
        </Aura>

        <Aura tone="rose" className={`${CARD} sm:col-span-2 xl:col-span-1`}>
          <CardTop
            title="Connect an AI client"
            href="/app/settings/mcp"
            link="How to connect an AI client"
          />
          <Rings className="absolute top-1/2 left-1/2 -z-1 w-72 -translate-x-1/2 -translate-y-1/2" />
          <p className="max-w-[17rem] rounded-xl bg-aura-paper/85 px-3.5 py-2.5 text-sm text-aura-ink">
            Claude, or any client that speaks MCP, can search these documents too.
          </p>
        </Aura>
      </aside>

      <div className={cn("grid items-start gap-5 lg:grid-cols-2", isAdmin && "xl:grid-cols-3")}>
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
    </div>
  )
}
