/** Aura: a card of moving colour, for the one or two things on a page that matter most. */

import type { HTMLAttributes } from "react"

import { cn } from "../../utils/cn"

const TONE = { green: "aura-green", orange: "aura-orange", rose: "aura-rose" } as const

export type AuraTone = keyof typeof TONE

export interface AuraProps extends HTMLAttributes<HTMLDivElement> {
  tone: AuraTone
}

export function Aura({ tone, className, ...props }: AuraProps) {
  return <div className={cn("aura", TONE[tone], className)} {...props} />
}
