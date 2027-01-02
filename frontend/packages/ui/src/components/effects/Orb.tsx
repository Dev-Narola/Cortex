/** Orb: a ball of coloured glass. Give it a width. */

import { cn } from "../../utils/cn"

const TONE = { green: "orb-green", orange: "orb-orange", blue: "orb-blue" } as const

export type OrbTone = keyof typeof TONE

export function Orb({ tone = "green", className }: { tone?: OrbTone; className?: string }) {
  return <span aria-hidden className={cn("orb", TONE[tone], className)} />
}
