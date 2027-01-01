/** DialogHeader: top section of a Dialog. */

import type { HTMLAttributes } from "react"

import { cn } from "../../utils/cn"

const DialogHeader = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-1.5 text-left", className)} {...props} />
)
DialogHeader.displayName = "DialogHeader"

export { DialogHeader }
