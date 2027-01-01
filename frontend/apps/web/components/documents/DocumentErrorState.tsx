/** Tells the user what failed when the documents list cannot load, with a retry. */

"use client"

import type { ReactNode } from "react"

import { ErrorState } from "@cortex/ui"

import { toFrontendError } from "@/lib/http/errors"

export interface DocumentErrorStateProps {
  error: unknown
  onRetry: () => void
}

function explain(error: unknown): { title: string; description: string } {
  const fe = toFrontendError(error)
  switch (fe.kind) {
    case "network":
      return {
        title: "Can't reach Cortex",
        description: "Check your connection, then try again.",
      }
    case "server":
      return { title: "The server hit an error", description: "Try again in a moment." }
    case "unauthorized":
    case "forbidden":
      return {
        title: "You don't have access",
        description: "Your session may have expired. Sign in again, or ask your workspace admin.",
      }
    default:
      return { title: "Something went wrong", description: fe.message }
  }
}

export function DocumentErrorState({ error, onRetry }: DocumentErrorStateProps): ReactNode {
  return <ErrorState {...explain(error)} onRetry={onRetry} />
}
