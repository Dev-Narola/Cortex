/** Drawer: side-anchored sheet built on Radix Dialog. */

"use client"

import * as DialogPrimitive from "@radix-ui/react-dialog"
import { type VariantProps, cva } from "class-variance-authority"
import { type ComponentPropsWithoutRef, type ElementRef, forwardRef } from "react"

import { cn } from "../../utils/cn"
import { useReturnFocus } from "../../utils/use-return-focus"

const Drawer = DialogPrimitive.Root
const DrawerTrigger = DialogPrimitive.Trigger
const DrawerPortal = DialogPrimitive.Portal
const DrawerClose = DialogPrimitive.Close

const drawerContentVariants = cva(
  "fixed z-50 flex flex-col gap-4 overflow-hidden bg-popover text-popover-foreground shadow-xl",
  {
    variants: {
      side: {
        // Holds lists whose open entry is a pane of glass, which needs the grey of the page to show.
        left: "inset-y-2 left-2 w-[85vw] max-w-sm rounded-2xl bg-background data-[state=open]:animate-slide-in-left",
        right:
          "inset-y-2 right-2 w-[calc(100vw-1rem)] max-w-sm rounded-2xl data-[state=open]:animate-slide-in-right",
        top: "inset-x-0 top-0 max-h-[80dvh] w-full border-b",
        bottom: "inset-x-0 bottom-0 max-h-[80dvh] w-full border-t",
      },
    },
    defaultVariants: { side: "right" },
  },
)

export type DrawerContentVariantProps = VariantProps<typeof drawerContentVariants>

export interface DrawerContentProps
  extends ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
    DrawerContentVariantProps {
  /** Custom max-width override (e.g. `"max-w-md"` for a wide inspector). */
  widthClassName?: string
}

const DrawerContent = forwardRef<ElementRef<typeof DialogPrimitive.Content>, DrawerContentProps>(
  (
    { className, children, side, widthClassName, onOpenAutoFocus, onCloseAutoFocus, ...props },
    ref,
  ) => {
    const focus = useReturnFocus(onOpenAutoFocus, onCloseAutoFocus)
    return (
      <DrawerPortal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          ref={ref}
          className={cn(drawerContentVariants({ side }), widthClassName, className)}
          {...props}
          {...focus}
        >
          {children}
        </DialogPrimitive.Content>
      </DrawerPortal>
    )
  },
)
DrawerContent.displayName = "DrawerContent"

const DrawerHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-1.5 p-6 pb-2 text-left", className)} {...props} />
)
DrawerHeader.displayName = "DrawerHeader"

const DrawerTitle = forwardRef<
  ElementRef<typeof DialogPrimitive.Title>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("text-xl font-medium leading-tight tracking-[-0.025em]", className)}
    {...props}
  />
))
DrawerTitle.displayName = "DrawerTitle"

const DrawerDescription = forwardRef<
  ElementRef<typeof DialogPrimitive.Description>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
DrawerDescription.displayName = "DrawerDescription"

const DrawerBody = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex-1 overflow-y-auto px-6 py-2", className)} {...props} />
)
DrawerBody.displayName = "DrawerBody"

const DrawerFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex flex-col-reverse gap-2 border-t border-border p-6 pt-4 sm:flex-row sm:justify-end sm:space-x-2",
      className,
    )}
    {...props}
  />
)
DrawerFooter.displayName = "DrawerFooter"

export {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  drawerContentVariants,
}
