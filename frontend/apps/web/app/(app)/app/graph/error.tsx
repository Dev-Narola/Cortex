/** Catches what breaks while the graph renders, such as a browser without WebGL. */

"use client"

import { useEffect } from "react"

import { ErrorState, PageHeader } from "@cortex/ui"

export default function GraphError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error("[graph/error.tsx]", error)
  }, [error])

  return (
    <div className="flex flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader title="Knowledge graph" />
      <ErrorState
        title="The graph could not be drawn"
        description="The browser may have hardware acceleration turned off, or an old graphics driver. Try again, or use search instead."
        onRetry={reset}
      />
    </div>
  )
}
