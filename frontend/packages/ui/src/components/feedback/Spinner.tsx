/** Spinner: animated loading indicator. */

import { Loader2 } from "lucide-react"

import { cn } from "../../utils/cn"

const SIZES = {
  sm: "h-3 w-3",
  md: "h-4 w-4",
  lg: "h-6 w-6",
} as const

export type SpinnerSize = keyof typeof SIZES

export interface SpinnerProps {
  /** Default `md`. */
  size?: SpinnerSize
  /** Accessible label. When set, the icon gets `role="status"`. */
  label?: string
  className?: string
}

export function Spinner({ size = "md", label, className }: SpinnerProps) {
  const a11y = label
    ? ({ role: "status", "aria-label": label } as const)
    : ({ "aria-hidden": true, focusable: false } as const)
  return <Loader2 className={cn("animate-spin text-current", SIZES[size], className)} {...a11y} />
}
