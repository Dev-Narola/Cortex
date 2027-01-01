/** Sidebar: the primary nav rail. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

export type SidebarState = "expanded" | "collapsed" | "mobile"

const STATE = {
  expanded: "w-56",
  collapsed: "w-14",
  mobile: "w-full max-w-xs",
} as const

export interface SidebarProps extends HTMLAttributes<HTMLElement> {
  /** Default `expanded`. */
  state?: SidebarState
}

const Sidebar = forwardRef<HTMLElement, SidebarProps>(
  ({ className, state = "expanded", ...props }, ref) => (
    <aside
      ref={ref}
      data-state={state}
      className={cn(
        "flex h-full flex-col border-r border-border bg-background-2 text-foreground",
        "transition-[width] duration-200 ease-out",
        STATE[state],
        className,
      )}
      {...props}
    />
  ),
)
Sidebar.displayName = "Sidebar"

export { Sidebar }
