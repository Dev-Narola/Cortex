/** SourceMark: the yellow number that ties a statement to the passage behind it. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

export interface SourceMarkProps extends HTMLAttributes<HTMLSpanElement> {
  n: number
}

const SourceMark = forwardRef<HTMLSpanElement, SourceMarkProps>(
  ({ n, className, ...props }, ref) => (
    <span
      ref={ref}
      className={cn(
        "inline-flex h-[1.125rem] min-w-[1.125rem] shrink-0 items-center justify-center rounded-full bg-mark px-1 font-mono text-[0.6875rem] font-medium leading-none text-mark-foreground",
        className,
      )}
      {...props}
    >
      {n}
    </span>
  ),
)
SourceMark.displayName = "SourceMark"

export { SourceMark }
