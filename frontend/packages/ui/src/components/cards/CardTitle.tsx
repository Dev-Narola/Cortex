/** CardTitle: the primary heading of a card. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

const CardTitle = forwardRef<HTMLHeadingElement, HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h3 ref={ref} className={cn("text-base font-semibold", className)} {...props} />
  ),
)
CardTitle.displayName = "CardTitle"

export { CardTitle }
