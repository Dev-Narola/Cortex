/** The 3D view. Loaded only when it is needed, because three.js is large. */

"use client"

import { OrbitControls } from "@react-three/drei"
import { Canvas, useThree } from "@react-three/fiber"
import { useEffect, useMemo } from "react"
import { SphereGeometry } from "three"

import { usePrefersReducedMotion } from "@/lib/motion/reduced-motion"

import { GraphEdge } from "./graph-edge"
import { GraphNode } from "./graph-node"
import { edgeToken, nodeStates, nodeToken, useTokenValues } from "./graph-style"
import type { GraphCanvasProps } from "./types"

/** In larger graphs names would cover each other, so they show on demand. */
const ALWAYS_LABEL_MAX_NODES = 24
const ALWAYS_LABEL_MAX_EDGES = 16

/** Moves the camera back until the whole disc is in view, also in a narrow canvas. */
function FitCamera({ extent }: { extent: number }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as {
    target?: { set: (...v: number[]) => void }
    update?: () => void
  } | null
  const invalidate = useThree((s) => s.invalidate)
  const narrow = useThree((s) => Math.min(1, s.size.width / Math.max(1, s.size.height)))
  useEffect(() => {
    const distance = (extent * 2.3 + 2) / narrow
    camera.position.set(0, 0, Math.min(60, Math.max(7, distance)))
    camera.lookAt(0, 0, 0)
    controls?.target?.set(0, 0, 0)
    controls?.update?.()
    invalidate()
  }, [extent, narrow, camera, controls, invalidate])
  return null
}

export function GraphCanvas({
  data,
  selectedNodeId,
  activeEdgeId,
  onSelect,
  onEdgeSelect,
}: GraphCanvasProps) {
  const reducedMotion = usePrefersReducedMotion()
  const colorOf = useTokenValues()

  const sphere = useMemo(() => new SphereGeometry(1, 32, 24), [])

  const nodeById = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data.nodes])
  const states = useMemo(
    () => nodeStates(data, selectedNodeId, activeEdgeId),
    [data, selectedNodeId, activeEdgeId],
  )
  const extent = useMemo(
    () => Math.max(0, ...data.nodes.flatMap(({ position: [x, y] }) => [Math.abs(x), Math.abs(y)])),
    [data.nodes],
  )

  return (
    <Canvas
      // No tone mapping, so the balls keep the colours of the legend. Draws only on a change.
      flat
      frameloop="demand"
      camera={{ position: [0, 0, 9], fov: 50, near: 0.1, far: 100 }}
      // A thin line needs some room around it that a click hits.
      raycaster={{ params: { Line2: { threshold: 8 } } as never }}
      onCreated={({ gl }) => gl.setClearColor(0, 0)}
    >
      <ambientLight intensity={2.3} />
      <directionalLight position={[-5, 7, 9]} intensity={2.1} />
      <FitCamera extent={extent} />
      {data.edges.map((edge) => {
        const start = nodeById.get(edge.source)?.position
        const end = nodeById.get(edge.target)?.position
        if (!start || !end) return null
        const isActive = edge.id === activeEdgeId
        return (
          <GraphEdge
            key={edge.id}
            edge={edge}
            start={start}
            end={end}
            isActive={isActive}
            color={colorOf(edgeToken(isActive))}
            onSelect={onEdgeSelect}
            // In the whole graph the lines cross, and so would their names.
            showLabel={selectedNodeId !== null && data.edges.length <= ALWAYS_LABEL_MAX_EDGES}
          />
        )
      })}
      {data.nodes.map((node) => {
        const state = states.get(node.id) ?? "default"
        return (
          <GraphNode
            key={node.id}
            node={node}
            state={state}
            color={colorOf(nodeToken(state, node.type))}
            onSelect={onSelect}
            geometry={sphere}
            showLabel={data.nodes.length <= ALWAYS_LABEL_MAX_NODES}
          />
        )
      })}
      <OrbitControls
        enableDamping={!reducedMotion}
        dampingFactor={0.1}
        minDistance={3}
        maxDistance={70}
        makeDefault
      />
    </Canvas>
  )
}
