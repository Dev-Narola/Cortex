/** Skeleton: placeholder shape for server-data loading. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

const SKELETON_VARIANTS = {
  text: "h-3 w-full rounded",
  circle: "rounded-full",
  rect: "rounded-md",
  block: "h-24 w-full rounded-md",
} as const

export type SkeletonVariant = keyof typeof SKELETON_VARIANTS

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  /** Default `text`. */
  variant?: SkeletonVariant
  /** Custom size override (e.g. `"h-12 w-12"`). Overrides the variant's default size. */
  size?: string
}

const Skeleton = forwardRef<HTMLDivElement, SkeletonProps>(
  ({ className, variant = "text", size, style, ...props }, ref) => (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn("animate-pulse bg-secondary", SKELETON_VARIANTS[variant], size, className)}
      style={style}
      {...props}
    />
  ),
)
Skeleton.displayName = "Skeleton"

export { Skeleton }
