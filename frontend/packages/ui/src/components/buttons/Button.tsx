/** Button: the foundation of every interactive surface. */

import { Slot } from "@radix-ui/react-slot"
import { type ButtonHTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"
import { Spinner } from "../feedback/Spinner"
import { type ButtonVariantProps, buttonVariants } from "./button.variants"

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonVariantProps {
  /** Render as a child element (Next.js Link, etc.) while keeping button styles. */
  asChild?: boolean
  /** Show a spinner + dim the button. Click handlers are skipped. */
  loading?: boolean
  /** Icon rendered before the label. */
  iconLeft?: React.ReactNode
  /** Icon rendered after the label. */
  iconRight?: React.ReactNode
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      iconLeft,
      iconRight,
      disabled,
      children,
      ...props
    },
    ref,
  ) => {
    const Comp = asChild ? Slot : "button"
    const trailing = iconRight ? (
      <span aria-hidden="true" className="inline-flex shrink-0">
        {iconRight}
      </span>
    ) : null
    const leading = iconLeft ? (
      <span aria-hidden="true" className="inline-flex shrink-0">
        {iconLeft}
      </span>
    ) : null

    if (asChild) {
      // Slot requires a single React element child. We pass
      // through the children untouched; the call-site is
      // responsible for laying out the leading/trailing icons
      // inside the slotted child.
      return (
        <Comp
          className={cn(buttonVariants({ variant, size, className }))}
          ref={ref}
          aria-busy={loading || undefined}
          data-loading={loading || undefined}
          {...props}
        >
          {children}
        </Comp>
      )
    }

    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading || undefined}
        aria-busy={loading || undefined}
        data-loading={loading || undefined}
        {...props}
      >
        {leading}
        {loading ? (
          <span aria-hidden="true" data-testid="button-spinner" className="inline-flex shrink-0">
            <Spinner size="sm" />
          </span>
        ) : null}
        {children}
        {loading ? null : trailing}
      </Comp>
    )
  },
)
Button.displayName = "Button"

export { Button }
