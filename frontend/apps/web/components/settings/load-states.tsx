/** What stands in place of a settings list while it loads, or when it did not load. */

import { EmptyState, ErrorState, Skeleton, cn } from "@cortex/ui"

import { toFrontendError } from "@/lib/http/errors"

export function RowsSkeleton({
  what,
  rows = 3,
  className,
  "data-testid": testId,
}: { what: string; rows?: number; className?: string; "data-testid"?: string }) {
  return (
    <output
      aria-label={`Loading ${what}`}
      data-testid={testId}
      className={cn(
        "glass block divide-y divide-foreground/[0.07] rounded-2xl px-5 py-2 sm:px-6",
        className,
      )}
    >
      {[...Array(rows).keys()].map((row) => (
        <div key={row} className="flex items-center gap-6 py-4">
          <Skeleton size="h-4 w-2/5" />
          <Skeleton size="h-4 w-1/5" />
          <Skeleton size="h-4 w-16" className="ml-auto" />
        </div>
      ))}
    </output>
  )
}

export function LoadError({
  what,
  error,
  onRetry,
  forbidden,
  className,
}: {
  what: string
  error: unknown
  onRetry: () => unknown
  /** Who may see it, for a 403. */
  forbidden?: string
  className?: string
}) {
  const { status, message } = toFrontendError(error)
  if (status === 403 && forbidden) {
    return (
      <EmptyState
        icon="Lock"
        title={`You can't see ${what}`}
        description={forbidden}
        className={className}
      />
    )
  }
  return (
    <ErrorState
      title={`Couldn't load ${what}`}
      description={message}
      onRetry={() => void onRetry()}
      code={status ? String(status) : undefined}
      className={className}
    />
  )
}
