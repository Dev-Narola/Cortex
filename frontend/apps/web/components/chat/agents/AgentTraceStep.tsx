/** One step of an agent run: the number, the tool, its result in one line, and the time. */

import { Badge } from "@cortex/ui"

import type { AgentToolCall } from "@/types/agent"

import { formatLatency } from "./formatLatency"

export interface AgentTraceStepProps {
  /** Position in the run, from 1. */
  index: number
  step: AgentToolCall
}

export function AgentTraceStep({ index, step }: AgentTraceStepProps) {
  const failed = step.status === "error"

  return (
    <li
      className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 py-3 text-sm"
      data-step-index={index}
      data-step-status={step.status}
    >
      <span className="tabular text-muted-foreground">{index}</span>
      <span className="flex min-w-0 flex-wrap items-baseline gap-2">
        <span className="break-all font-mono text-[0.8125rem]" data-testid="agent-step-name">
          {step.name}
        </span>
        {failed ? <Badge variant="error">Failed</Badge> : null}
      </span>
      <span
        className="tabular text-right text-xs text-muted-foreground"
        data-testid="agent-step-latency"
      >
        {formatLatency(step.latencyMs)}
      </span>
      <p className="col-start-2 break-words text-muted-foreground" data-testid="agent-step-summary">
        {failed && step.error ? step.error : step.resultSummary}
      </p>
    </li>
  )
}
