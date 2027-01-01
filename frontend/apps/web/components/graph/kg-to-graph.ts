/** Turns API responses into the nodes and edges to draw. Same input, same places. */

import type { KGSearchResponse } from "@/types/kg"

import type { GraphData, GraphEdge, GraphNode, Vec3 } from "./types"

type Entity = KGSearchResponse["entities"][number]
type Relation = KGSearchResponse["relationships"][number]

const MIN_RADIUS = 2.5
const MAX_RADIUS = 16
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** Spreads entities over a disc that faces the camera, evenly at any size, the first in the middle. */
function placeOnDisc(entities: Entity[]): GraphNode[] {
  const count = entities.length
  const radius = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, 1.05 * Math.sqrt(count)))
  return entities.map((entity, i) => {
    const r = radius * Math.sqrt((i + 0.5) / count)
    const angle = i * GOLDEN_ANGLE
    // The small depth keeps the graph readable while it turns.
    return toNode(entity, [Math.cos(angle) * r, Math.sin(angle) * r, i % 2 === 0 ? 0.25 : -0.25])
  })
}

function toNode(entity: Entity, position: Vec3): GraphNode {
  return { id: entity.id, label: entity.name, type: entity.entity_type, position }
}

/** Leaves out relations to entities that are not in the graph. */
function toEdges(relations: readonly Relation[], nodes: GraphNode[]): GraphEdge[] {
  const ids = new Set(nodes.map((n) => n.id))
  return relations
    .filter((r) => ids.has(r.source_entity_id) && ids.has(r.target_entity_id))
    .map((r) => ({
      id: r.id,
      source: r.source_entity_id,
      target: r.target_entity_id,
      relationType: r.relationship_type,
    }))
}

/** One entity in the middle, with what it is connected to around it. */
export function toGraph({
  root,
  relations,
  neighbors,
}: {
  root: Entity
  relations: readonly Relation[]
  neighbors: readonly Entity[]
}): GraphData {
  const others = neighbors.filter((n) => n.id !== root.id).sort((a, b) => a.id.localeCompare(b.id))
  const nodes = [toNode(root, [0, 0, 0]), ...placeOnDisc([root, ...others]).slice(1)]
  return { nodes, edges: toEdges(relations, nodes) }
}

/** Every entity of a response, the best connected in the middle. */
export function searchToGraph({ entities, relationships }: KGSearchResponse): GraphData {
  const degree = new Map<string, number>()
  for (const r of relationships) {
    for (const id of [r.source_entity_id, r.target_entity_id]) {
      degree.set(id, (degree.get(id) ?? 0) + 1)
    }
  }
  const nodes = placeOnDisc(
    [...entities].sort(
      (a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.id.localeCompare(b.id),
    ),
  )
  return { nodes, edges: toEdges(relationships, nodes) }
}
