/** Asks the backend if its database and Redis answer. Never throws: no connection is a result too. */

import { apiConfig } from "@cortex/config"

export type HealthStatus =
  | { kind: "healthy"; latencyMs: number }
  | { kind: "degraded"; latencyMs: number; body: unknown }
  | { kind: "unavailable"; reason: string }

export interface HealthCheckOptions {
  baseUrl?: string
  signal?: AbortSignal
  timeoutMs?: number
}

const DEFAULT_TIMEOUT_MS = 5_000

export async function checkHealth(options: HealthCheckOptions = {}): Promise<HealthStatus> {
  const baseUrl = options.baseUrl ?? apiConfig.baseUrl
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const url = `${baseUrl.replace(/\/$/, "")}/health/ready`

  const started = performance.now()
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  // Stop on the caller's signal or on the timeout, whichever comes first.
  if (options.signal) {
    if (options.signal.aborted) controller.abort()
    else options.signal.addEventListener("abort", () => controller.abort())
  }

  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      credentials: "omit",
      headers: { Accept: "application/json" },
    })
    const latencyMs = Math.round(performance.now() - started)
    if (res.ok) return { kind: "healthy", latencyMs }
    return { kind: "degraded", latencyMs, body: await res.json().catch(() => null) }
  } catch (err) {
    const reason =
      err instanceof Error
        ? err.name === "AbortError"
          ? `Timed out after ${timeoutMs}ms`
          : err.message
        : "Unknown error"
    return { kind: "unavailable", reason }
  } finally {
    clearTimeout(timeoutId)
  }
}
