/** The page of one agent run: task, answer, facts, steps, and a run that cannot be opened. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@cortex/api-client"

import { AgentRunView } from "@/app/(app)/app/agents/[agentId]/runs/[runId]/AgentRunView"
import { getApiClient } from "@/lib/auth/api-client"

vi.mock("@/lib/auth/api-client", () => ({ getApiClient: vi.fn() }))

const run = {
  id: "r1",
  agent_id: "a1",
  tenant_id: "t",
  user_id: "u",
  input: "Which grippers does line 3 use?",
  output: "Line 3 uses the G4.",
  status: "completed",
  iterations: 2,
  tool_call_count: 1,
  total_tokens: 1234,
  started_at: "2026-10-18T10:00:00Z",
  completed_at: "2026-10-18T10:00:04.5Z",
  steps: [],
  tool_calls: [],
}

const get = vi.fn()

beforeEach(() => {
  vi.mocked(getApiClient).mockReturnValue({ get } as never)
  get.mockReset().mockImplementation(async (url: string) => {
    if (url.includes("/runs/")) return run
    return { items: [{ id: "a1", name: "Support analyst", model: "gpt-oss-20b" }], total: 1 }
  })
})

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
  render(
    <QueryClientProvider client={qc}>
      <AgentRunView agentId="a1" runId="r1" />
    </QueryClientProvider>,
  )
}

describe("AgentRunView", () => {
  it("shows the task, the answer and the facts of the run", async () => {
    renderView()
    expect(await screen.findByText("Which grippers does line 3 use?")).toBeInTheDocument()
    expect(screen.getByText("Line 3 uses the G4.")).toBeInTheDocument()
    expect(
      await screen.findByRole("heading", { level: 1, name: "Run of Support analyst" }),
    ).toBeInTheDocument()
    const facts = screen
      .getAllByRole("definition")
      .map((dd) => `${dd.previousElementSibling?.textContent}: ${dd.textContent}`)
    expect(facts).toEqual([
      "State: Completed",
      "Time: 4.5s",
      "Tokens: 1,234",
      "Tool calls: 1",
      "Model answers: 2",
      "Agent's model: gpt-oss-20b",
    ])
  })

  it("explains a run without an answer", async () => {
    get.mockImplementation(async (url: string) =>
      url.includes("/runs/")
        ? { ...run, output: "", status: "stopped", completed_at: null }
        : { items: [], total: 0 },
    )
    renderView()
    expect(await screen.findByText(/ended without an answer/i)).toBeInTheDocument()
    expect(screen.getByText("Stopped")).toBeInTheDocument()
  })

  it("says when the run does not exist, without an empty list of steps", async () => {
    get.mockRejectedValue(new ApiError(404, { message: "not found" }))
    renderView()
    expect(await screen.findByText("Couldn't open this run")).toBeInTheDocument()
    expect(screen.queryByTestId("agent-trace")).toBeNull()
  })
})
