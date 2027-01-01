/** What the 2D and the 3D view draw. `kg-to-graph.ts` makes it from the API responses. */

export type GraphNodeState = "default" | "selected" | "traced" | "dimmed"

export type Vec3 = [number, number, number]

export interface GraphNode {
  id: string
  label: string
  type: string
  /** Place in the 3D view. */
  position: Vec3
}

export interface GraphEdge {
  id: string
  /** Node ids. */
  source: string
  target: string
  relationType?: string
}

export interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

/** The 2D and the 3D view take the same props. */
export interface GraphCanvasProps {
  data: GraphData
  selectedNodeId: string | null
  /** The relation that the user traces. */
  activeEdgeId?: string | null
  onSelect: (id: string) => void
  onEdgeSelect?: (edgeId: string) => void
}
