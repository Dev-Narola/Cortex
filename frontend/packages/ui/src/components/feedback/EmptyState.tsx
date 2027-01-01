/** EmptyState: "there's nothing here yet" surface. */

import type { HTMLAttributes } from "react"

import { Icon, type IconName } from "../../icons/Icon"
import { cn } from "../../utils/cn"
import { Button } from "../buttons/Button"

export interface EmptyStateProps extends HTMLAttributes<HTMLDivElement> {
  /** Lucide icon name. Default `Inbox`. */
  icon?: IconName
  /** Headline. */
  title: string
  /** Supporting text under the title. */
  description?: string
  /** Primary action button label. */
  actionLabel?: string
  /** Click handler for the action button. */
  onAction?: () => void
  /** Secondary action (e.g. "Learn more" link). */
  secondaryLabel?: string
  onSecondaryAction?: () => void
}

const EmptyState = ({
  className,
  icon = "Inbox",
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
  ...props
}: EmptyStateProps) => (
  <div
    className={cn("flex flex-col items-start gap-3 border-t border-foreground py-8", className)}
    {...props}
  >
    <Icon name={icon} size="md" tone="muted" />
    <div className="space-y-1">
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      {description ? <p className="max-w-md text-sm text-muted-foreground">{description}</p> : null}
    </div>
    {actionLabel || secondaryLabel ? (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {actionLabel ? (
          <Button onClick={onAction} variant="default" size="sm">
            {actionLabel}
          </Button>
        ) : null}
        {secondaryLabel ? (
          <Button onClick={onSecondaryAction} variant="ghost" size="sm">
            {secondaryLabel}
          </Button>
        ) : null}
      </div>
    ) : null}
  </div>
)
EmptyState.displayName = "EmptyState"

export { EmptyState }
