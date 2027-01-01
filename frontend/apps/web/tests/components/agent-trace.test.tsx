import { render, screen, within } from "@testing-library/react"
import { expect, it } from "vitest"

import { AgentTrace } from "@/components/chat/agents/AgentTrace"
import type { AgentToolCall } from "@/types/agent"

function call(name: string, overrides: Partial<AgentToolCall> = {}): AgentToolCall {
  return {
    id: name,
    name,
    resultSummary: "5 chunks",
    latencyMs: 420,
    status: "ok",
    error: null,
    ...overrides,
  }
}

it("lists the steps of the run, numbered, in the order of the backend", () => {
  render(
    <AgentTrace
      steps={[
        call("tool_z", { resultSummary: "Found 5 relevant chunks" }),
        call("generate_answer", { resultSummary: "Done", latencyMs: 1200 }),
      ]}
    />,
  )
  const items = within(screen.getByTestId("agent-trace-steps")).getAllByRole("listitem")
  expect(items.map((i) => i.textContent)).toEqual([
    "1tool_z420msFound 5 relevant chunks",
    "2generate_answer1.2sDone",
  ])
})

it("says when the run has no steps", () => {
  render(<AgentTrace steps={[]} />)
  expect(screen.getByText(/used no tools/i)).toBeInTheDocument()
})
