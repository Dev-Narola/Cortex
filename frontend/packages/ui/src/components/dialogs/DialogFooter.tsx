/** DialogFooter: bottom action row of a Dialog. */

import type { HTMLAttributes } from "react"

import { cn } from "../../utils/cn"

const DialogFooter = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)}
    {...props}
  />
)
DialogFooter.displayName = "DialogFooter"

export { DialogFooter }
