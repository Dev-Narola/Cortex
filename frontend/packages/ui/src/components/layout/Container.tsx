/** Container: a content-width cap with consistent horizontal padding. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

const SIZE = {
  sm: "max-w-2xl",
  md: "max-w-4xl",
  lg: "max-w-6xl",
  xl: "max-w-7xl",
  full: "max-w-none",
} as const

export type ContainerSize = keyof typeof SIZE

export interface ContainerProps extends HTMLAttributes<HTMLDivElement> {
  size?: ContainerSize
  /** Default `wide`. `narrow` tightens the mobile padding. */
  density?: "narrow" | "wide"
}

const Container = forwardRef<HTMLDivElement, ContainerProps>(
  ({ className, size = "lg", density = "wide", ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "mx-auto w-full",
        SIZE[size],
        density === "narrow" ? "px-2 sm:px-4" : "px-4 sm:px-6 lg:px-8",
        className,
      )}
      {...props}
    />
  ),
)
Container.displayName = "Container"

export { Container }
