/** Text: semantic body copy primitive. */

import { type VariantProps, cva } from "class-variance-authority"
import { type HTMLAttributes, createElement, forwardRef } from "react"

import { cn } from "../utils/cn"

const textVariants = cva("text-foreground", {
  variants: {
    size: {
      xs: "text-xs",
      sm: "text-sm",
      md: "text-base",
      lg: "text-lg",
      xl: "text-xl",
    },
    tone: {
      default: "text-foreground",
      muted: "text-muted-foreground",
      success: "text-success",
      warning: "text-warning",
      destructive: "text-destructive",
    },
    weight: {
      normal: "font-normal",
      medium: "font-medium",
      semibold: "font-semibold",
      bold: "font-bold",
    },
  },
  defaultVariants: {
    size: "md",
    tone: "default",
    weight: "normal",
  },
})

export type TextElement = "p" | "span" | "div" | "label" | "li" | "dd"

export interface TextProps
  extends Omit<HTMLAttributes<HTMLElement>, "children">,
    VariantProps<typeof textVariants> {
  /** The HTML element to render. Defaults to `p`. */
  as?: TextElement
  children?: React.ReactNode
}

const Text = forwardRef<HTMLElement, TextProps>(
  ({ className, size, tone, weight, as = "p", children, ...props }, ref) =>
    createElement(as ?? "p", {
      ref,
      className: cn(textVariants({ size, tone, weight, className })),
      ...props,
      children,
    }),
)
Text.displayName = "Text"

export { Text }
