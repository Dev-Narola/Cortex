import { type VariantProps, cva } from "class-variance-authority"

export const inputVariants = cva(
  [
    // Base surface
    "flex w-full items-center gap-2 rounded-md border bg-background px-3 text-sm text-foreground",
    "transition-colors hover:border-foreground/50",
    "focus-within:outline-none focus-within:border-ring focus-within:ring-1 focus-within:ring-ring",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-within:ring-destructive",
    "data-[readonly]:bg-muted/40",
  ].join(" "),
  {
    variants: {
      size: {
        sm: "h-8 text-xs",
        md: "h-10 [@media(pointer:coarse)]:h-11",
        lg: "h-11 text-base",
      },
      state: {
        default: "border-input",
        error: "border-destructive focus-within:ring-destructive",
        success: "border-success focus-within:ring-success",
      },
    },
    defaultVariants: {
      size: "md",
      state: "default",
    },
  },
)

export type InputVariantProps = VariantProps<typeof inputVariants>
