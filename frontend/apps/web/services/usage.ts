/** Usage and cost of the workspace: a hand-written mirror of the backend's billing API. */

import { apiConfig } from "@cortex/config"

import { getApiClient } from "@/lib/auth/api-client"

export interface UsageSummary {
  /** `from` is included, `to` is not (UTC). */
  period: {
    from: string
    to: string
  }
  /** All recorded model calls: chat, embedding and rerank. */
  requests: number
  embedding_tokens: number
  completion_input_tokens: number
  completion_output_tokens: number
  /** Reranked passages. */
  rerank_units: number
  estimated_cost_usd: number
}

export interface TenantUsageAggregate {
  tenant_id: string
  period_start: string | null
  period_end: string | null
  total_cost_usd: number
  /** Event type, then unit type, then amount. Each event type also has a `cost_usd`. */
  by_event: Record<string, Record<string, number>>
}

export interface UsageEvent {
  id: string
  event_type: string
  units: number
  unit_type: string
  cost_usd: number
  provider: string | null
  model: string | null
  resource_id: string | null
  input_tokens: number
  output_tokens: number
  total_tokens: number
  pricing_version: string | null
  created_at: string
}

/** The words for each type, in the order of the usage table. */
export const USAGE_TYPES: Record<string, string> = {
  embedding: "Reading documents and questions",
  completion: "Answers and agents",
  rerank: "Ranking",
  storage: "Storage",
  request: "Requests",
}

/** A type that is not in the list yet is shown as it is. */
export function usageTypeLabel(type: string): string {
  return USAGE_TYPES[type] ?? type
}

/** The totals of the current month (UTC). */
export function getUsageSummary(signal?: AbortSignal) {
  return getApiClient().get<UsageSummary>(apiConfig.paths.tenantUsageSummary, { signal })
}

/** The current month (UTC), by type of call. */
export function getUsageByType(signal?: AbortSignal) {
  return getApiClient().get<TenantUsageAggregate>(apiConfig.paths.tenantUsage, { signal })
}

/** The newest 50 calls. Owners and admins only. */
export async function getUsageEvents(signal?: AbortSignal) {
  const page = await getApiClient().get<{ items: UsageEvent[] }>(apiConfig.paths.usageEvents, {
    query: { limit: 50 },
    signal,
  })
  return page.items
}
