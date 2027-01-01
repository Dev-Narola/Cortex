/** Says whether the status of the documents changes live, or is asked for again and again. */

import type { ReactNode } from "react"

import { cn } from "@cortex/ui"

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
      className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground"
    >
      <span
        aria-hidden
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          state === "open" ? "bg-success" : state === "polling" ? "bg-warning" : "bg-faint",
        )}
      />
      {COPY[state]}
    </output>
  )
}
