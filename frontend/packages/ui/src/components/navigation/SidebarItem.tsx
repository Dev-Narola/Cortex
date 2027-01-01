/** SidebarItem: a single nav row. */

import { Slot } from "@radix-ui/react-slot"
import { type AnchorHTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

export type SidebarItemState = "default" | "active" | "disabled"

const STATE = {
  default: "text-muted-foreground hover:bg-muted hover:text-foreground",
  active: "bg-brand-soft text-brand-ink",
  disabled: "opacity-50 pointer-events-none",
} as const

export interface SidebarItemProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  /** Default `default`. */
  state?: SidebarItemState
  /** Default `false`. Set `true` to render a `next/link` child as the anchor. */
  asChild?: boolean
  /** Left-aligned icon (lucide node). */
  iconLeft?: React.ReactNode
  /** Optional right-aligned badge (count, "new" pill, etc.). */
  iconRight?: React.ReactNode
}

const SidebarItem = forwardRef<HTMLAnchorElement, SidebarItemProps>(
  (
    { className, state = "default", asChild = false, iconLeft, iconRight, children, ...props },
    ref,
  ) => {
    const classNames = cn(
      "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors duration-fast [@media(pointer:coarse)]:h-11",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      STATE[state],
      className,
    )

    if (asChild) {
      // Slot requires a single React element child. The caller
      // composes the icon + label inside the slotted element.
      return (
        <Slot
          ref={ref as never}
          data-state={state}
          aria-current={state === "active" ? "page" : undefined}
          className={classNames}
          {...props}
        >
          {children}
        </Slot>
      )
    }

    return (
      <a
        ref={ref}
        data-state={state}
        aria-current={state === "active" ? "page" : undefined}
        className={classNames}
        {...props}
      >
        {iconLeft ? (
          <span className="shrink-0" aria-hidden>
            {iconLeft}
          </span>
        ) : null}
        <span className="flex-1 truncate">{children}</span>
        {iconRight ? (
          <span className="shrink-0" aria-hidden>
            {iconRight}
          </span>
        ) : null}
      </a>
    )
  },
)
SidebarItem.displayName = "SidebarItem"

export { SidebarItem }
