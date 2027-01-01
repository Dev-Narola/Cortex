/** Agents and their runs: `/api/v1/agents`. */

import { getApiClient } from "@/lib/auth/api-client"
import type { AgentRun, AgentRunStatus, AgentToolCall, AgentToolCallStatus } from "@/types/agent"

export interface Agent {
  id: string
  name: string
  description: string
  system_prompt: string
  model: string
  status: "active" | "inactive" | "archived"
  configuration: { max_iterations: number; temperature: number; max_tokens: number }
  created_at: string
  updated_at: string
}

export interface AgentList {
  items: Agent[]
  total: number
}

export interface CreateAgentInput {
  name: string
  description: string
  system_prompt: string
  model: string
}

export interface ExecuteAgentResult {
  run_id: string
  status: string
  result: string
  iterations: number
  tool_calls: number
  stop_reason: string | null
}

export function listAgents(signal?: AbortSignal) {
  return getApiClient().get<AgentList>("/api/v1/agents", {
    query: { limit: 100 },
    signal,
  })
}

export function createAgent(input: CreateAgentInput) {
  return getApiClient().post<Agent>("/api/v1/agents", input)
}

export function deleteAgent(id: string) {
  return getApiClient().delete<void>(`/api/v1/agents/${encodeURIComponent(id)}`)
}

/** Waits for the whole run: until the agent has finished or reached its limits. */
export function executeAgent(id: string, message: string) {
  return getApiClient().post<ExecuteAgentResult>(
    `/api/v1/agents/${encodeURIComponent(id)}/execute`,
    { message },
  )
}

interface BackendToolCall {
  id: string
  name: string
  result_summary: string
  latency_ms: number | null
  status: AgentToolCallStatus
  error: string | null
}

interface BackendRun {
  id: string
  input: string
  output: string
  status: AgentRunStatus
  iterations: number
  tool_call_count: number
  total_tokens: number
  started_at: string | null
  completed_at: string | null
  tool_calls: BackendToolCall[]
}

function toAgentToolCall(raw: BackendToolCall): AgentToolCall {
  return {
    id: raw.id,
    name: raw.name,
    resultSummary: raw.result_summary,
    latencyMs: raw.latency_ms,
    status: raw.status,
    error: raw.error,
  }
}

function toAgentRun(raw: BackendRun): AgentRun {
  return {
    id: raw.id,
    input: raw.input,
    output: raw.output,
    status: raw.status,
    iterations: raw.iterations,
    toolCallCount: raw.tool_call_count,
    totalTokens: raw.total_tokens,
    startedAt: raw.started_at,
    completedAt: raw.completed_at,
    toolCalls: raw.tool_calls.map(toAgentToolCall),
  }
}

/** One run with its steps, converted from the API's snake_case. */
export async function getAgentRun(id: string, signal?: AbortSignal): Promise<AgentRun> {
  const raw = await getApiClient().get<BackendRun>(
    `/api/v1/agents/runs/${encodeURIComponent(id)}`,
    { signal },
  )
  return toAgentRun(raw)
}
