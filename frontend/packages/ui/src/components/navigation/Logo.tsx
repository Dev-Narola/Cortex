/**
 * Logo: a "C" made of lines. They are the lines of a document and the layers of a cortex, and the
 * lime line that comes out of the middle is the passage behind an answer. The same drawing is in
 * apps/web/public/favicon.svg and app-icon.svg.
 */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"

const SIZES = {
  sm: { mark: "h-5", text: "text-base" },
  md: { mark: "h-7", text: "text-xl" },
  lg: { mark: "h-9", text: "text-2xl" },
  xl: { mark: "h-12", text: "text-3xl" },
} as const

export type LogoSize = keyof typeof SIZES

/** A ring, cut into five slices, open on the right. */
const SLICES = [
  "M14.76.65A15.4 15.4 0 0 0 5.7 4.55H26.3A15.4 15.4 0 0 0 17.24.65z",
  "M3.26 7.35A15.4 15.4 0 0 0 1.35 11.25H9.44A8.1 8.1 0 0 1 22.56 11.25H30.65A15.4 15.4 0 0 0 28.74 7.35z",
  "M.72 14.05A15.4 15.4 0 0 0 .72 17.95H8.14A8.1 8.1 0 0 1 8.14 14.05z",
  "M1.35 20.75H9.44A8.1 8.1 0 0 0 22.56 20.75H30.65A15.4 15.4 0 0 1 28.74 24.65H3.26A15.4 15.4 0 0 1 1.35 20.75z",
  "M5.7 27.45H26.3A15.4 15.4 0 0 1 17.24 31.35H14.76A15.4 15.4 0 0 1 5.7 27.45z",
]

export interface LogoMarkProps {
  /** The lime line reads line after line: Cortex is working. */
  isThinking?: boolean
  className?: string
}

/** The sign alone, in the colour of the text around it. Decorative: say the name next to it. */
export function LogoMark({ isThinking = false, className }: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 34 32"
      aria-hidden="true"
      className={cn("w-auto shrink-0 overflow-visible", isThinking && "logo-thinking", className)}
    >
      <g fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
        {SLICES.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <rect
        className="logo-line"
        x="13"
        y="13.45"
        width="21"
        height="5.1"
        rx="2.55"
        fill="var(--mark)"
      />
    </svg>
  )
}

export interface LogoProps extends HTMLAttributes<HTMLSpanElement> {
  /** Default `md`. */
  size?: LogoSize
  /** Show the wordmark text. Default `true`. */
  showText?: boolean
  /** Accessible label. Default `"Cortex"`. */
  title?: string
}

const Logo = forwardRef<HTMLSpanElement, LogoProps>(
  ({ className, size = "md", showText = true, title = "Cortex", ...props }, ref) => (
    <span
      ref={ref}
      className={cn(
        "inline-flex items-center gap-2 font-medium tracking-[-0.045em] text-foreground",
        className,
      )}
      {...props}
    >
      <LogoMark className={SIZES[size].mark} />
      <span className={showText ? SIZES[size].text : "sr-only"}>{title}</span>
    </span>
  ),
)
Logo.displayName = "Logo"

export { Logo }
