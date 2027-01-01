/** Dialog: accessible modal built on Radix. */

"use client"

import * as DialogPrimitive from "@radix-ui/react-dialog"

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger
const DialogPortal = DialogPrimitive.Portal
const DialogClose = DialogPrimitive.Close
const DialogOverlay = DialogPrimitive.Overlay

export { Dialog, DialogClose, DialogOverlay, DialogPortal, DialogTrigger }
