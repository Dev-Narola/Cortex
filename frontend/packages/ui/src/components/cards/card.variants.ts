import { type VariantProps, cva } from "class-variance-authority"

/** A box is the exception: use it for one thing that stands apart, not for every section. */
export const cardVariants = cva("rounded-xl border border-border text-card-foreground", {
  variants: {
    variant: {
      default: "bg-card",
      quiet: "border-transparent bg-background-2",
      interactive:
        "cursor-pointer bg-card transition-colors duration-fast hover:border-border-strong hover:bg-background-2",
    },
    padding: { none: "", sm: "p-3", md: "p-5", lg: "p-6" },
  },
  defaultVariants: { variant: "default", padding: "md" },
})

export type CardVariantProps = VariantProps<typeof cardVariants>
