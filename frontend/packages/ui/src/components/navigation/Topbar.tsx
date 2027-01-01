/** Topbar: the top chrome of the authenticated app. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

export interface TopbarProps extends HTMLAttributes<HTMLElement> {
  /** Left slot (menu toggle + breadcrumb). */
  start?: React.ReactNode
  /** Centre slot (search). */
  center?: React.ReactNode
  /** Right slot (notifications + user menu). */
  end?: React.ReactNode
}

const Topbar = forwardRef<HTMLElement, TopbarProps>(
  ({ className, start, center, end, children, ...props }, ref) => (
    <header
      ref={ref}
      className={cn(
        "sticky top-0 z-30 flex h-14 w-full items-center gap-2 border-b border-border bg-background px-4",
        className,
      )}
      {...props}
    >
      {start ? <div className="flex items-center gap-2">{start}</div> : null}
      {center ? <div className="mx-2 hidden flex-1 justify-center sm:flex">{center}</div> : null}
      {end ? (
        <div className="ml-auto flex items-center gap-2">{end}</div>
      ) : (
        <div className="ml-auto" />
      )}
      {children}
    </header>
  ),
)
Topbar.displayName = "Topbar"

export { Topbar }
