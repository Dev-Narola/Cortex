/** StatusDot: a small light in front of words that say the same. Green sends out a ring: it is live. */

import { cn } from "../../utils/cn"

const TONE = {
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-error",
  idle: "bg-faint",
} as const

export type StatusDotTone = keyof typeof TONE

export function StatusDot({ tone }: { tone: StatusDotTone }) {
  return (
    <span aria-hidden className="relative flex h-2 w-2 shrink-0">
      {tone === "success" ? (
        <span className="absolute inset-0 animate-ping rounded-full bg-success opacity-60" />
      ) : null}
      <span className={cn("relative h-full w-full rounded-full", TONE[tone])} />
    </span>
  )
}
