/** TableRow: semantic `<tr>` with selection + interactive states. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

export type TableRowState = "default" | "selected" | "disabled" | "loading"

export interface TableRowProps extends HTMLAttributes<HTMLTableRowElement> {
  state?: TableRowState
  interactive?: boolean
}

const STATE = {
  default: "",
  selected: "bg-brand-soft",
  disabled: "opacity-50 pointer-events-none",
  loading: "opacity-70 pointer-events-none",
} as const

const TableRow = forwardRef<HTMLTableRowElement, TableRowProps>(
  ({ className, state = "default", interactive, ...props }, ref) => (
    <tr
      ref={ref}
      data-state={state === "default" ? undefined : state}
      className={cn(
        "border-b border-foreground/[0.07] transition-colors last:border-b-0",
        interactive ? "hover:bg-muted cursor-pointer" : "",
        STATE[state],
        className,
      )}
      {...props}
    />
  ),
)
TableRow.displayName = "TableRow"

export { TableRow }
