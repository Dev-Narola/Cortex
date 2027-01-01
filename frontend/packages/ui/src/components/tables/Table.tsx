/** Table: the responsive scrolling surface. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

const Table = forwardRef<HTMLTableElement, HTMLAttributes<HTMLTableElement>>(
  ({ className, ...props }, ref) => (
    <div className="relative w-full overflow-x-auto">
      <table ref={ref} className={cn("w-full caption-bottom text-sm", className)} {...props} />
    </div>
  ),
)
Table.displayName = "Table"

export { Table }
