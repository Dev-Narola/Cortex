/** Label: accessible form label. */

"use client"

import * as LabelPrimitive from "@radix-ui/react-label"
import { type ComponentPropsWithoutRef, type ElementRef, type ReactNode, forwardRef } from "react"

import { cn } from "../../../utils/cn"

export interface LabelProps extends ComponentPropsWithoutRef<typeof LabelPrimitive.Root> {
  /** Marks the field as required (adds a `*` indicator). */
  required?: boolean
  /** Optional helper text under the label. */
  description?: ReactNode
}

const Label = forwardRef<ElementRef<typeof LabelPrimitive.Root>, LabelProps>(
  ({ className, required, description, children, ...props }, ref) => (
    <div className="flex flex-col gap-1.5">
      <LabelPrimitive.Root
        ref={ref}
        className={cn(
          "flex items-center gap-1 text-sm font-medium leading-none text-foreground",
          "peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
          className,
        )}
        {...props}
      >
        {children}
        {required ? (
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        ) : null}
      </LabelPrimitive.Root>
      {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
    </div>
  ),
)
Label.displayName = "Label"

export { Label }
