/** The steps of one agent run, in the order the backend returns them. */

import { Section } from "@cortex/ui"

import type { AgentToolCall } from "@/types/agent"

import { AgentTraceStep } from "./AgentTraceStep"

export function AgentTrace({ steps }: { steps: AgentToolCall[] }) {
  return (
    <Section title="Steps" data-testid="agent-trace">
      {steps.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          The agent used no tools and wrote no answer.
        </p>
      ) : (
        <ol className="-mt-2 divide-y divide-foreground/[0.07]" data-testid="agent-trace-steps">
          {steps.map((step, i) => (
            <AgentTraceStep key={step.id} index={i + 1} step={step} />
          ))}
        </ol>
      )}
    </Section>
  )
}
