/** PageHeader: the title + description + actions row at the top of a page. */

import type { HTMLAttributes, ReactNode } from "react"

import { cn } from "../../utils/cn"

export interface PageHeaderProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  title: ReactNode
  description?: ReactNode
  breadcrumb?: ReactNode
  actions?: ReactNode
}

const PageHeader = ({
  className,
  title,
  description,
  breadcrumb,
  actions,
  children,
  ...props
}: PageHeaderProps) => (
  <header className={cn("flex flex-col gap-3", className)} {...props}>
    {breadcrumb ? <div className="-mb-1">{breadcrumb}</div> : null}
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
      <div className="min-w-0 flex-1 space-y-2">
        <h1 className="text-balance text-3xl font-normal leading-[1.1] tracking-[-0.035em] text-foreground sm:text-[2.5rem]">
          {title}
        </h1>
        {description ? (
          <p className="max-w-2xl text-pretty text-[0.9375rem] text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
    {children}
  </header>
)
PageHeader.displayName = "PageHeader"

export { PageHeader }
