/** TableToolbar: the row above the table. */

import type { HTMLAttributes } from "react"

import { cn } from "../../utils/cn"

export interface TableToolbarProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  title?: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
}

const TableToolbar = ({
  className,
  title,
  description,
  actions,
  children,
  ...props
}: TableToolbarProps) => (
  <div
    className={cn(
      "flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4",
      className,
    )}
    {...props}
  >
    {title || description ? (
      <div className="min-w-0 flex-1">
        {title ? <div className="text-base font-semibold">{title}</div> : null}
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
    ) : null}
    {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    {children}
  </div>
)
TableToolbar.displayName = "TableToolbar"

export { TableToolbar }
