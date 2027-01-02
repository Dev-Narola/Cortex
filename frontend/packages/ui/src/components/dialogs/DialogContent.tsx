/** DialogContent: the modal surface itself. */

"use client"

import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { type ComponentPropsWithoutRef, type ElementRef, forwardRef } from "react"

import { cn } from "../../utils/cn"
import { useReturnFocus } from "../../utils/use-return-focus"
import { type DialogContentVariantProps, dialogContentVariants } from "./dialog.variants"

export interface DialogContentProps
  extends ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
    DialogContentVariantProps {
  /** Show the top-right X close button. Default `true`. */
  showClose?: boolean
}

const DialogContent = forwardRef<ElementRef<typeof DialogPrimitive.Content>, DialogContentProps>(
  (
    { className, children, size, showClose = true, onOpenAutoFocus, onCloseAutoFocus, ...props },
    ref,
  ) => {
    const focus = useReturnFocus(onOpenAutoFocus, onCloseAutoFocus)
    return (
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          ref={ref}
          className={cn(
            dialogContentVariants({ size }),
            "data-[state=open]:animate-pop-in",
            className,
          )}
          {...props}
          {...focus}
        >
          {children}
          {showClose ? (
            <DialogPrimitive.Close
              className="absolute right-4 top-4 cursor-pointer rounded-full p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    )
  },
)
DialogContent.displayName = DialogPrimitive.Content.displayName

export { DialogContent }
