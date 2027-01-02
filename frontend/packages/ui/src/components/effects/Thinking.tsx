/** Thinking: the logo reads line after line while Cortex works. Say what it is waiting for. */

import type { HTMLAttributes } from "react"

import { cn } from "../../utils/cn"
import { LogoMark } from "../navigation/Logo"

export function Thinking({ className, children, ...props }: HTMLAttributes<HTMLOutputElement>) {
  return (
    <output className={cn("flex items-center gap-3 text-sm", className)} {...props}>
      <LogoMark isThinking className="h-7" />
      <span className="text-shimmer">{children}</span>
    </output>
  )
}
