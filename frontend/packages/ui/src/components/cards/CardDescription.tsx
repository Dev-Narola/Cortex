/** CardDescription: the subtitle / supporting text of a card. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

const CardDescription = forwardRef<HTMLParagraphElement, HTMLAttributes<HTMLParagraphElement>>(
  ({ className, ...props }, ref) => (
    <p ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
  ),
)
CardDescription.displayName = "CardDescription"

export { CardDescription }
