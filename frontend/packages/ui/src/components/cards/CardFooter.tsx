/** CardFooter: the bottom action row of a card. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

export type CardFooterJustify = "start" | "center" | "end" | "between"

export interface CardFooterProps extends HTMLAttributes<HTMLDivElement> {
  /** Default `end`. Where the action buttons sit on the row. */
  justify?: CardFooterJustify
}

const JUSTIFY = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
  between: "justify-between",
} as const

const CardFooter = forwardRef<HTMLDivElement, CardFooterProps>(
  ({ className, justify = "end", ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "mt-4 flex items-center gap-2 border-t border-border pt-4",
        JUSTIFY[justify],
        className,
      )}
      {...props}
    />
  ),
)
CardFooter.displayName = "CardFooter"

export { CardFooter }
