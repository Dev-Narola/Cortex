/** Agent runs in camelCase. `services/agents/getAgentRun.ts` converts them from the API. */

export type AgentRunStatus = "started" | "running" | "completed" | "failed" | "stopped"

export type AgentToolCallStatus = "ok" | "error" | "unknown"

/** One tool call. The final answer is in the list too: last, with the name `generate_answer`. */
export interface AgentToolCall {
  id: string
  name: string
  resultSummary: string
  /** Time of the whole step, so all calls of one step have the same value. Null when it has no end. */
  latencyMs: number | null
  status: AgentToolCallStatus
  error: string | null
}

export interface AgentRun {
  id: string
  input: string
  output: string
  status: AgentRunStatus
  iterations: number
  toolCallCount: number
  totalTokens: number
  startedAt: string | null
  completedAt: string | null
  toolCalls: AgentToolCall[]
}
