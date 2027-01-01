/** Card: the standard surface container. */

import { type HTMLAttributes, forwardRef } from "react"

import { cn } from "../../utils/cn"
import { type CardVariantProps, cardVariants } from "./card.variants"

export interface CardProps extends HTMLAttributes<HTMLDivElement>, CardVariantProps {}

const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant, padding, ...props }, ref) => (
    <div ref={ref} className={cn(cardVariants({ variant, padding }), className)} {...props} />
  ),
)
Card.displayName = "Card"

export { Card }
