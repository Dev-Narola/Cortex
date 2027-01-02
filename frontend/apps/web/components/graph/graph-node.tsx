/** One entity in the 3D view: a shiny ball with its name below. */

"use client"

import { Html, useCursor } from "@react-three/drei"
import { memo, useState } from "react"
import type { BufferGeometry } from "three"

import { cn } from "@cortex/ui"

import { DIMMED_OPACITY, LABEL_HALO } from "./graph-style"
import type { GraphNode as GraphNodeData, GraphNodeState } from "./types"

export interface GraphNodeProps {
  node: GraphNodeData
  state: GraphNodeState
  color: string
  onSelect: (id: string) => void
  /** Shared by all nodes; the scale makes the size. */
  geometry: BufferGeometry
  /** Large graphs show names only for the pointer, the selection and the traced relation. */
  showLabel: boolean
}

const SCALE: Record<GraphNodeState, number> = {
  default: 0.26,
  dimmed: 0.22,
  traced: 0.34,
  selected: 0.4,
}

// Memoized: typing in the search field must not draw hundreds of nodes again.
export const GraphNode = memo(function GraphNode({
  node,
  state,
  color,
  onSelect,
  geometry,
  showLabel,
}: GraphNodeProps) {
  const [hovered, setHovered] = useState(false)
  useCursor(hovered)
  const scale = SCALE[state]
  const focused = hovered || state === "selected" || state === "traced"

  return (
    <group position={node.position}>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: a mesh gets no key events; the panel lists the connected entities as buttons */}
      <mesh
        scale={scale}
        geometry={geometry}
        onClick={(e) => {
          e.stopPropagation()
          onSelect(node.id)
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHovered(true)
        }}
        onPointerOut={() => setHovered(false)}
      >
        <meshPhongMaterial
          color={color}
          specular={color}
          shininess={45}
          transparent
          opacity={state === "dimmed" ? DIMMED_OPACITY : 1}
        />
      </mesh>
      {showLabel || focused ? (
        <Html
          position={[0, -scale, 0]}
          center
          zIndexRange={[0, 0]}
          style={{ pointerEvents: "none" }}
        >
          <span
            className={cn(
              "block translate-y-3 select-none truncate text-xs text-foreground",
              LABEL_HALO,
              focused ? "max-w-72 font-semibold" : "max-w-40",
            )}
          >
            {node.label}
          </span>
        </Html>
      ) : null}
    </group>
  )
})
