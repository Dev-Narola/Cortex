/** CardHeader: top of a card. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

const CardHeader = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("flex flex-col space-y-1.5 pb-0", className)} {...props} />
  ),
)
CardHeader.displayName = "CardHeader"

export { CardHeader }
