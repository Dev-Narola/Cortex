/** Rings: circles that spread from one point, for a thing that others connect to. */

import { cn } from "../../utils/cn"

export function Rings({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("relative block aspect-square", className)}>
      {["0s", "-1.2s", "-2.4s"].map((animationDelay) => (
        <span
          key={animationDelay}
          style={{ animationDelay }}
          className="absolute inset-0 animate-ripple rounded-full border border-current"
        />
      ))}
      <span className="absolute inset-[38%] rounded-full bg-mark" />
    </span>
  )
}
