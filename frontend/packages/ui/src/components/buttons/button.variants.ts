import { type VariantProps, cva } from "class-variance-authority"

export const buttonVariants = cva(
  [
    "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium",
    "transition-[background-color,color,scale,opacity] duration-fast active:scale-[0.97]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:opacity-45",
    "data-[loading=true]:pointer-events-none data-[loading=true]:opacity-80",
    // A finger needs more room than a pointer.
    "[@media(pointer:coarse)]:min-h-11",
    "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  ].join(" "),
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover",
        secondary: "bg-secondary text-foreground hover:bg-border",
        outline: "border border-border-strong bg-glass-strong text-foreground hover:bg-card",
        ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
        destructive: "bg-destructive text-destructive-foreground hover:opacity-90",
        link: "text-brand-ink underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3.5 text-[0.8125rem]",
        md: "h-9 px-4.5",
        lg: "h-12 px-6 text-base",
        icon: "h-9 w-9 [@media(pointer:coarse)]:min-w-11",
      },
    },
    defaultVariants: { variant: "default", size: "md" },
  },
)

export type ButtonVariantProps = VariantProps<typeof buttonVariants>
