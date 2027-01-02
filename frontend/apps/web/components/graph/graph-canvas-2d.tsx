/**
 * The simplified view, for small screens, less motion and weak devices: an SVG with rings around
 * one entity. It is as large as its names need, and scrolls inside its own box.
 */

"use client"

import { type ReactNode, useEffect, useMemo, useRef } from "react"

import { cn } from "@cortex/ui"

import { DIMMED_OPACITY, edgeToken, nodeStates, nodeToken } from "./graph-style"
import type { GraphCanvasProps, GraphData } from "./types"

const FIRST_RING = 112
const RING_GAP = 80
/** Width on a ring that one name needs, and the space for names around the last ring. */
const NAME_WIDTH = 104
const MARGIN = 72
const MAX_NAME = 18

interface Layout {
  centerId: string | null
  /** Distance from the centre, per node. */
  places: Map<string, { x: number; y: number }>
  size: number
}

/** The selected (or best connected) entity, its neighbours around it, then everything else. */
function layoutRings({ nodes, edges }: GraphData, selectedId: string | null): Layout {
  const neighbours = new Map<string, Set<string>>(nodes.map((n) => [n.id, new Set()]))
  for (const { source, target } of edges) {
    neighbours.get(source)?.add(target)
    neighbours.get(target)?.add(source)
  }
  const linksOf = (id: string) => neighbours.get(id)?.size ?? 0
  const center =
    nodes.find((n) => n.id === selectedId) ??
    [...nodes].sort((a, b) => linksOf(b.id) - linksOf(a.id))[0]
  if (!center) return { centerId: null, places: new Map(), size: 0 }

  const near = neighbours.get(center.id) ?? new Set()
  const others = nodes.filter((n) => n.id !== center.id)
  const places = new Map([[center.id, { x: 0, y: 0 }]])
  let radius = FIRST_RING
  for (const group of [
    others.filter((n) => near.has(n.id)),
    others.filter((n) => !near.has(n.id)),
  ]) {
    for (let placed = 0; placed < group.length; radius += RING_GAP) {
      const ring = group.slice(placed, placed + Math.floor((2 * Math.PI * radius) / NAME_WIDTH))
      ring.forEach((n, i) => {
        const angle = (2 * Math.PI * i) / ring.length - Math.PI / 2
        places.set(n.id, { x: radius * Math.cos(angle), y: radius * Math.sin(angle) })
      })
      placed += ring.length
    }
  }
  return { centerId: center.id, places, size: 2 * (radius - RING_GAP + MARGIN) }
}

export function GraphCanvas2D({
  data,
  selectedNodeId,
  activeEdgeId,
  onSelect,
  onEdgeSelect,
}: GraphCanvasProps): ReactNode {
  const scroller = useRef<HTMLDivElement>(null)
  const { centerId, places, size } = useMemo(
    () => layoutRings(data, selectedNodeId),
    [data, selectedNodeId],
  )
  const states = useMemo(
    () => nodeStates(data, selectedNodeId, activeEdgeId),
    [data, selectedNodeId, activeEdgeId],
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new centre or size moves the middle
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
  }, [centerId, size])

  return (
    <div
      ref={scroller}
      // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields
      role="group"
      aria-label="Knowledge graph, simplified view"
      data-testid="graph-canvas-2d"
      className="h-full w-full overflow-auto"
    >
      <div className="grid min-h-full w-max min-w-full place-items-center">
        {/* biome-ignore lint/a11y/noSvgWithoutTitle: the group around it has the name */}
        <svg width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`}>
          {/* One light for all balls, whatever their colour. */}
          <radialGradient id="ball-light" cx="0.35" cy="0.28" r="0.8">
            <stop offset="0" stopColor="var(--aura-paper)" stopOpacity="0.85" />
            <stop offset="0.5" stopColor="var(--aura-paper)" stopOpacity="0" />
          </radialGradient>
          {data.edges.map((edge) => {
            const from = places.get(edge.source)
            const to = places.get(edge.target)
            if (!from || !to) return null
            const active = edge.id === activeEdgeId
            return (
              // biome-ignore lint/a11y/useKeyWithClickEvents: the panel lists the same relations
              <line
                key={edge.id}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                strokeWidth={active ? 2 : 1}
                className="cursor-pointer"
                style={{ stroke: `var(${edgeToken(active)})` }}
                onClick={() => onEdgeSelect?.(edge.id)}
              />
            )
          })}
          {data.nodes.map((node) => {
            const place = places.get(node.id)
            if (!place) return null
            const state = states.get(node.id) ?? "default"
            const focused = state === "selected" || state === "traced"
            const r = focused ? 14 : 10
            return (
              <g
                key={node.id}
                transform={`translate(${place.x}, ${place.y})`}
                onClick={() => onSelect(node.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    onSelect(node.id)
                  }
                }}
                tabIndex={0}
                // biome-ignore lint/a11y/useSemanticElements: an SVG cannot hold a <button>
                role="button"
                aria-label={`Select ${node.label}`}
                data-testid={`graph-2d-node-${node.id}`}
                data-state={state}
                className="group cursor-pointer outline-none"
              >
                {/* A finger needs more room than the dot. */}
                <circle
                  r={22}
                  fill="transparent"
                  className="group-focus-visible:stroke-ring"
                  strokeWidth={2}
                />
                <circle
                  r={r}
                  style={{ fill: `var(${nodeToken(state, node.type)})` }}
                  fillOpacity={state === "dimmed" ? DIMMED_OPACITY : 1}
                />
                {state === "dimmed" ? null : <circle r={r} fill="url(#ball-light)" />}
                <text
                  y={r + 16}
                  textAnchor="middle"
                  strokeWidth={3}
                  className={cn(
                    "fill-foreground stroke-background text-xs [paint-order:stroke]",
                    focused && "font-semibold",
                  )}
                >
                  {node.label.length > MAX_NAME
                    ? `${node.label.slice(0, MAX_NAME - 1)}…`
                    : node.label}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
