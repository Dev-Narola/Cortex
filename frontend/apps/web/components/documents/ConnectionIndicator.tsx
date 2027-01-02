/** Says whether the status of the documents changes live, or is asked for again and again. */

import type { ReactNode } from "react"

import { StatusDot } from "@cortex/ui"

import type { WebSocketState } from "@/lib/websocket/client"

const COPY: Record<Exclude<WebSocketState, "idle">, string> = {
  connecting: "Connecting…",
  open: "Live",
  closing: "No live updates",
  closed: "No live updates",
  polling: "Checking every 5 seconds",
}

export function ConnectionIndicator({ state }: { state: WebSocketState }): ReactNode {
  if (state === "idle") return null
  return (
    <output
      aria-live="polite"
      className="inline-flex items-center gap-2 whitespace-nowrap text-xs text-muted-foreground"
    >
      <StatusDot tone={state === "open" ? "success" : state === "polling" ? "warning" : "idle"} />
      {COPY[state]}
    </output>
  )
}
