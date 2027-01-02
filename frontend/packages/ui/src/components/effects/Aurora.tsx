/** Aurora: the coloured light that moves slowly behind a page. Its parent needs `relative isolate`. */

import { cn } from "../../utils/cn"

export function Aurora({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("aurora", className)}>
      <span />
      <span />
      <span />
      <span />
    </div>
  )
}
