import { type VariantProps, cva } from "class-variance-authority"

export const dialogContentVariants = cva(
  "fixed left-1/2 top-1/2 z-50 grid grid-cols-1 w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 gap-5 max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-popover p-6 text-popover-foreground shadow-xl sm:p-7",
  {
    variants: {
      size: {
        sm: "max-w-sm",
        md: "max-w-md",
        lg: "max-w-lg",
        xl: "max-w-2xl",
        fullscreen: "max-w-[calc(100vw-2rem)] h-[calc(100dvh-2rem)]",
      },
    },
    defaultVariants: {
      size: "md",
    },
  },
)

export type DialogContentVariantProps = VariantProps<typeof dialogContentVariants>
