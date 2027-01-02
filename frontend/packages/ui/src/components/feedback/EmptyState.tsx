/** EmptyState: nothing is here yet, and what to do about it. */

import type { HTMLAttributes } from "react"

import { Icon, type IconName } from "../../icons/Icon"
import { cn } from "../../utils/cn"
import { Button } from "../buttons/Button"
import { Orb } from "../effects/Orb"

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
    className={cn(
      "glass flex flex-col items-center gap-5 rounded-2xl px-6 py-12 text-center",
      className,
    )}
    {...props}
  >
    <span className="relative flex h-24 w-32 items-center justify-center">
      <Orb tone="orange" className="absolute left-1 top-0 w-14 animate-breathe" />
      <Orb
        tone="green"
        className="absolute bottom-0 right-1 w-16 animate-breathe [animation-delay:-2.5s]"
      />
      <span className="glass-sheet flex h-14 w-14 animate-float items-center justify-center rounded-xl">
        <Icon name={icon} size="lg" />
      </span>
    </span>
    <div className="space-y-1.5">
      <h3 className="text-xl font-medium tracking-[-0.02em] text-foreground">{title}</h3>
      {description ? (
        <p className="max-w-md text-pretty text-sm text-muted-foreground">{description}</p>
      ) : null}
    </div>
    {actionLabel || secondaryLabel ? (
      <div className="flex flex-wrap items-center justify-center gap-2">
        {actionLabel ? (
          <Button onClick={onAction} variant="default">
            {actionLabel}
          </Button>
        ) : null}
        {secondaryLabel ? (
          <Button onClick={onSecondaryAction} variant="ghost">
            {secondaryLabel}
          </Button>
        ) : null}
      </div>
    ) : null}
  </div>
)
EmptyState.displayName = "EmptyState"

export { EmptyState }
