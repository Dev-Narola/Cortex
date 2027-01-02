/** ErrorState: "something went wrong" surface. */

import { AlertTriangle } from "lucide-react"
import type { HTMLAttributes } from "react"

import { cn } from "../../utils/cn"
import { Button } from "../buttons/Button"

export interface ErrorStateProps extends HTMLAttributes<HTMLDivElement> {
  /** Headline. */
  title?: string
  /** Supporting text under the title. */
  description?: string
  /** Retry button label. */
  retryLabel?: string
  onRetry?: () => void
  /** Error code displayed as a small badge. */
  code?: string
  /** Custom icon node. Defaults to a warning triangle. */
  icon?: React.ReactNode
}

const ErrorState = ({
  className,
  title = "Something went wrong",
  description,
  retryLabel = "Try again",
  onRetry,
  code,
  icon,
  ...props
}: ErrorStateProps) => (
  <div
    role="alert"
    className={cn(
      "glass relative flex flex-col items-start gap-3 rounded-2xl px-6 py-7",
      className,
    )}
    {...props}
  >
    {code ? (
      <span className="absolute right-6 top-6 font-mono text-xs text-destructive">{code}</span>
    ) : null}
    <span
      aria-hidden
      className="flex h-10 w-10 items-center justify-center rounded-full bg-error/12 text-destructive"
    >
      {icon ?? <AlertTriangle className="h-5 w-5" />}
    </span>
    <div className="space-y-1">
      <h3 className="text-lg font-medium tracking-[-0.02em] text-foreground">{title}</h3>
      {description ? <p className="max-w-md text-sm text-muted-foreground">{description}</p> : null}
    </div>
    {onRetry ? (
      <Button onClick={onRetry} variant="outline" size="sm" className="mt-2">
        {retryLabel}
      </Button>
    ) : null}
  </div>
)
ErrorState.displayName = "ErrorState"

export { ErrorState }
