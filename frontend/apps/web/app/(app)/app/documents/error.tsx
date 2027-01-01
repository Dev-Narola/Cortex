/** Catches what breaks while the documents page renders. A failed request has its own state. */

"use client"

import { useEffect } from "react"

import { ErrorState, PageHeader } from "@cortex/ui"

export default function DocumentsError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error("[documents/error.tsx]", error)
  }, [error])

  return (
    <div className="flex flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader title="Documents" />
      <ErrorState
        description="A part of this page failed. Try again, or reload the page."
        onRetry={reset}
      />
    </div>
  )
}
