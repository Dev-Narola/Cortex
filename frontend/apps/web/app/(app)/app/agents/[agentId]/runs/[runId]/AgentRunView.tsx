/** One agent run: the task, the answer, the steps, and the facts in the margin. */

"use client"

import Link from "next/link"
import type { ReactNode } from "react"

import { Badge, type BadgeProps, ErrorState, PageHeader, Section, Skeleton } from "@cortex/ui"

import { AgentTrace } from "@/components/chat/agents/AgentTrace"
import { formatLatency } from "@/components/chat/agents/formatLatency"
import { useAgentRun, useAgents } from "@/hooks/agents"
import { toFrontendError } from "@/lib/http/errors"
import { formatInt } from "@/lib/utils/format"
import type { AgentRun, AgentRunStatus } from "@/types/agent"

const STATE: Record<AgentRunStatus, { label: string; variant: BadgeProps["variant"] }> = {
  started: { label: "Started", variant: "default" },
  running: { label: "Running", variant: "default" },
  completed: { label: "Completed", variant: "success" },
  failed: { label: "Failed", variant: "error" },
  stopped: { label: "Stopped", variant: "warning" },
}

function duration({ startedAt, completedAt }: AgentRun): string {
  return formatLatency(
    startedAt && completedAt ? Date.parse(completedAt) - Date.parse(startedAt) : null,
  )
}

export function AgentRunView({ agentId, runId }: { agentId: string; runId: string }) {
  const { data: run, isPending, error, refetch } = useAgentRun(runId)
  const agents = useAgents()
  // Undefined once the agent is deleted; its runs stay readable.
  const agent = agents.data?.items.find((a) => a.id === agentId)

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6" data-testid="agent-run-page">
      <PageHeader
        breadcrumb={
          <Link
            href="/app/agents"
            className="rounded-sm text-sm text-brand-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Back to agents
          </Link>
        }
        title={agent ? `Run of ${agent.name}` : "Agent run"}
        className="[&_h1]:break-words"
      />

      {error && !run ? (
        <ErrorState
          title="Couldn't open this run"
          description={
            toFrontendError(error).kind === "not_found"
              ? "It does not exist, or it belongs to another workspace."
              : toFrontendError(error).message
          }
          onRetry={() => void refetch()}
          data-testid="agent-run-header-error"
        />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="flex min-w-0 flex-col gap-5" data-run-status={run?.status}>
            {isPending ? (
              <output className="block space-y-8" data-testid="agent-run-header-loading">
                <span className="sr-only">Loading run…</span>
                <Skeleton size="h-20 w-full" />
                <div className="space-y-3">
                  <Skeleton size="h-4 w-full" />
                  <Skeleton size="h-4 w-11/12" />
                  <Skeleton size="h-4 w-2/3" />
                </div>
              </output>
            ) : run ? (
              <>
                <p className="whitespace-pre-wrap break-words rounded-2xl bg-primary px-6 py-5 text-lg text-primary-foreground">
                  <span className="sr-only">Task: </span>
                  {run.input}
                </p>
                <Section title="Answer">
                  <p className="max-w-[70ch] whitespace-pre-wrap break-words text-base leading-relaxed">
                    {run.output || (
                      <span className="text-muted-foreground">
                        The run ended without an answer. The steps show how far it came.
                      </span>
                    )}
                  </p>
                </Section>
                <AgentTrace steps={run.toolCalls} />
              </>
            ) : null}
          </div>

          {run ? (
            <Section title="About this run">
              <dl className="-mt-2 divide-y divide-foreground/[0.07] text-sm">
                <Fact label="State">
                  <Badge variant={STATE[run.status].variant}>{STATE[run.status].label}</Badge>
                </Fact>
                <Fact label="Time">{duration(run)}</Fact>
                <Fact label="Tokens">{formatInt(run.totalTokens)}</Fact>
                <Fact label="Tool calls">{formatInt(run.toolCallCount)}</Fact>
                <Fact label="Model answers">{formatInt(run.iterations)}</Fact>
                {agent ? (
                  <Fact label="Agent's model">
                    <span className="font-mono text-xs">{agent.model}</span>
                  </Fact>
                ) : null}
              </dl>
            </Section>
          ) : null}
        </div>
      )}
    </div>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="tabular min-w-0 break-words text-right">{children}</dd>
    </div>
  )
}
