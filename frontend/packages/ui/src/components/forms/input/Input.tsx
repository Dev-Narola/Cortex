/** Input: a field for one line, with room for something before or after the text. */

"use client"

import { type InputHTMLAttributes, type ReactNode, forwardRef } from "react"

import { cn } from "../../../utils/cn"
import { type InputVariantProps, inputVariants } from "./input.variants"

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "prefix">,
    InputVariantProps {
  /** Decoration only: hidden from screen readers. */
  prefix?: ReactNode
  suffix?: ReactNode
}

const AFFIX = "inline-flex shrink-0 text-muted-foreground"

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, size, state, prefix, suffix, type = "text", readOnly, ...props }, ref) => (
    <div
      className={cn(inputVariants({ size, state }), className)}
      data-readonly={readOnly || undefined}
    >
      {prefix ? (
        <span aria-hidden="true" className={AFFIX}>
          {prefix}
        </span>
      ) : null}
      <input
        ref={ref}
        type={type}
        readOnly={readOnly}
        aria-invalid={state === "error" || undefined}
        className="h-full w-full min-w-0 flex-1 border-0 bg-transparent p-0 outline-none placeholder:text-faint disabled:cursor-not-allowed"
        {...props}
      />
      {suffix ? (
        <span aria-hidden="true" className={AFFIX}>
          {suffix}
        </span>
      ) : null}
    </div>
  ),
)
Input.displayName = "Input"

export { Input }
