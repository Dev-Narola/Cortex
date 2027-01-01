/** TableHeader: semantic `<thead>`. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

export interface TableHeaderProps extends HTMLAttributes<HTMLTableSectionElement> {
  /** Sticky to the top of the scroll container. */
  sticky?: boolean
}

const TableHeader = forwardRef<HTMLTableSectionElement, TableHeaderProps>(
  ({ className, sticky, ...props }, ref) => (
    <thead
      ref={ref}
      className={cn(
        "border-b border-t border-b-border border-t-foreground",
        sticky ? "sticky top-0 z-10 bg-background" : "",
        className,
      )}
      {...props}
    />
  ),
)
TableHeader.displayName = "TableHeader"

export { TableHeader }
