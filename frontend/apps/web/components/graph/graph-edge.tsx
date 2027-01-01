/** One relation in the 3D view: a line of the same width at any zoom, with its name in small graphs. */

"use client"

import { Html, Line } from "@react-three/drei"
import { memo, useMemo } from "react"

import { cn } from "@cortex/ui"

import { LABEL_HALO } from "./graph-style"
import { relationWords } from "./relation-words"
import type { GraphEdge as GraphEdgeData, Vec3 } from "./types"

export interface GraphEdgeProps {
  edge: GraphEdgeData
  start: Vec3
  end: Vec3
  /** The relation that the user traces. */
  isActive: boolean
  color: string
  onSelect?: (edgeId: string) => void
  showLabel: boolean
}

export const GraphEdge = memo(function GraphEdge({
  edge,
  start,
  end,
  isActive,
  color,
  onSelect,
  showLabel,
}: GraphEdgeProps) {
  // A new array would make the line build its geometry again.
  const points = useMemo(() => [start, end], [start, end])

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a <group> gets no key events; the panel lists the same relations
    <group
      onClick={(e) => {
        e.stopPropagation()
        onSelect?.(edge.id)
      }}
    >
      <Line points={points} color={color} lineWidth={isActive ? 2.5 : 1} />
      {edge.relationType && (showLabel || isActive) ? (
        <Html
          position={[(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, (start[2] + end[2]) / 2]}
          center
          zIndexRange={[0, 0]}
          style={{ pointerEvents: "none" }}
        >
          <span
            className={cn(
              "select-none whitespace-nowrap text-xs",
              LABEL_HALO,
              isActive ? "font-medium text-brand-ink" : "text-muted-foreground",
            )}
          >
            {relationWords(edge.relationType)}
          </span>
        </Html>
      ) : null}
    </group>
  )
})
