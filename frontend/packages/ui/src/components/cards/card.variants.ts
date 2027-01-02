import { type VariantProps, cva } from "class-variance-authority"

/** A solid sheet, for what has to stand clear of the light behind it. Most panes are `Section`. */
export const cardVariants = cva("rounded-xl text-card-foreground shadow-soft", {
  variants: {
    variant: {
      default: "bg-card",
      quiet: "bg-background-2 shadow-none",
      interactive:
        "cursor-pointer bg-card transition-[translate,box-shadow] duration-base ease-out-quint hover:-translate-y-0.5 hover:shadow-lg",
    },
    padding: { none: "", sm: "p-3", md: "p-5", lg: "p-6" },
  },
  defaultVariants: { variant: "default", padding: "md" },
})

export type CardVariantProps = VariantProps<typeof cardVariants>
