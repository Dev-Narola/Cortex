/** The stage a document is in, as a thin bar and a word. The bar grows only when the status changes. */

import type { ReactNode } from "react"

import { cn } from "@cortex/ui"

import { type DocumentStatus, statusLabel, statusProgress } from "@/lib/documents/status"

export interface DocumentIngestionProgressProps {
  status: DocumentStatus
  className?: string
}

export function DocumentIngestionProgress({
  status,
  className,
}: DocumentIngestionProgressProps): ReactNode {
  const value = statusProgress(status)
  const label = statusLabel(status)

  return (
    // biome-ignore lint/a11y/useFocusableInteractive: a progressbar is read-only status, not an interactive widget
    <div
      className={cn("flex items-center gap-2.5", className)}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-secondary" aria-hidden>
        <div
          className="shimmer h-full rounded-full bg-brand transition-[width] duration-base ease-out-quint"
          style={{ width: `${value}%` }}
        />
      </div>
      <span className="text-foreground">{label}</span>
    </div>
  )
}
