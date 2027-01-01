/** Which colour stands for which entity type. Only the types on screen are listed. */

import type { ReactNode } from "react"

import { cn } from "@cortex/ui"

import { typeToken } from "./graph-style"
import type { GraphNode } from "./types"

/** The colour of a type, as a dot in front of its name. */
export function TypeDot({ type, className }: { type: string; className?: string }): ReactNode {
  return (
    <span
      aria-hidden
      className={cn("h-2 w-2 shrink-0 rounded-full", className)}
      style={{ background: `var(${typeToken(type)})` }}
    />
  )
}

export function GraphLegend({ nodes }: { nodes: GraphNode[] }): ReactNode {
  const types = [...new Set(nodes.map((n) => n.type))].sort()
  // Types with the same colour stand behind one dot.
  const groups = [...new Set(types.map(typeToken))].map((token) =>
    types.filter((t) => typeToken(t) === token),
  )
  return (
    <ul aria-label="Entity types" className="flex flex-wrap gap-x-4 gap-y-1">
      {groups.map((group) => (
        <li key={group[0]} className="flex items-center gap-1.5">
          <TypeDot type={group[0] ?? ""} />
          <span className="first-letter:uppercase">{group.join(", ")}</span>
        </li>
      ))}
    </ul>
  )
}
