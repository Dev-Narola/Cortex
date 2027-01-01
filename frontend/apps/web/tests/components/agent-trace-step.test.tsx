import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { AgentTraceStep } from "@/components/chat/agents/AgentTraceStep"
import type { AgentToolCall } from "@/types/agent"

function renderStep(overrides: Partial<AgentToolCall> = {}) {
  render(
    <ol>
      <AgentTraceStep
        index={1}
        step={{
          id: "c1",
          name: "retrieve_documents",
          resultSummary: "5 chunks",
          latencyMs: 420,
          status: "ok",
          error: null,
          ...overrides,
        }}
      />
    </ol>,
  )
}

describe("AgentTraceStep", () => {
  it("shows the tool, its result and the time", () => {
    renderStep()
    expect(screen.getByTestId("agent-step-name")).toHaveTextContent("retrieve_documents")
    expect(screen.getByTestId("agent-step-summary")).toHaveTextContent("5 chunks")
    expect(screen.getByTestId("agent-step-latency")).toHaveTextContent("420ms")
    expect(screen.queryByText("Failed")).toBeNull()
  })

  it("shows a dash for a step that did not finish", () => {
    renderStep({ latencyMs: null })
    expect(screen.getByTestId("agent-step-latency")).toHaveTextContent("—")
  })

  it("says that a step failed, and why", () => {
    renderStep({ status: "error", resultSummary: "Tool failed", error: "graph offline" })
    expect(screen.getByText("Failed")).toBeInTheDocument()
    expect(screen.getByTestId("agent-step-summary").textContent).toBe("graph offline")
    expect(screen.getByRole("listitem")).toHaveAttribute("data-step-status", "error")
  })
})
