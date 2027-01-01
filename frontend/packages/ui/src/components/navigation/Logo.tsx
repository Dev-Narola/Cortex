/** Logo: the Cortex wordmark. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

const SIZES = {
  sm: { mark: "h-5 w-5", text: "text-sm" },
  md: { mark: "h-6 w-6", text: "text-base" },
  lg: { mark: "h-8 w-8", text: "text-lg" },
  xl: { mark: "h-10 w-10", text: "text-xl" },
} as const

export type LogoSize = keyof typeof SIZES

export interface LogoProps extends HTMLAttributes<HTMLSpanElement> {
  /** Default `md`. */
  size?: LogoSize
  /** Show the wordmark text. Default `true`. */
  showText?: boolean
  /** Accessible label. Default `"Cortex"`. */
  title?: string
}

const Logo = forwardRef<HTMLSpanElement, LogoProps>(
  ({ className, size = "md", showText = true, title = "Cortex", ...props }, ref) => {
    const dims = SIZES[size]
    return (
      <span
        ref={ref}
        className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}
        {...props}
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className={cn(dims.mark, "shrink-0")}
        >
          <rect width="32" height="32" rx="4" fill="var(--mark)" />
          <path
            d="M18.4 5.5 9.6 17.6h6l-1.9 8.9 8.8-12.3h-6l1.9-8.7z"
            fill="var(--mark-foreground)"
            stroke="var(--mark-foreground)"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
        {showText ? (
          <span className={cn(dims.text, "text-foreground")}>{title}</span>
        ) : (
          <span className="sr-only">{title}</span>
        )}
      </span>
    )
  },
)
Logo.displayName = "Logo"

export { Logo }
