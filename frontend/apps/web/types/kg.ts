/** The knowledge graph API types: a hand-written mirror of `/api/v1/graph/*`. */

export interface KGEntity {
  id: string
  tenant_id: string
  name: string
  entity_type: string
  description: string
  properties: Record<string, unknown>
  /** Set when this entity is a duplicate: the id of the main entity. */
  canonical_id: string | null
  /** The passage it was found in. Null when that passage is deleted. */
  source_chunk_id: string | null
  created_at: string
  /** Only when one entity is read, not in the list. */
  updated_at?: string
}

export interface KGRelationship {
  id: string
  tenant_id: string
  source_entity_id: string
  target_entity_id: string
  relationship_type: string
  /** 0 to 1. */
  confidence: number
  properties: Record<string, unknown>
  source_chunk_id: string | null
  created_at: string
}

export interface KGRelationshipListResponse {
  items: KGRelationship[]
  limit: number
}

/** The entities next to one entity. `listEntityRelations` gives the relationships. */
export interface KGNeighborResponse {
  entity_id: string
  neighbors: Array<{
    id: string
    name: string
    entity_type: string
    description: string
    canonical_id: string | null
    source_chunk_id: string | null
  }>
}

/** Entities with a matching name and up to 20 relationships of each. The other end may not be in `entities`. */
export interface KGSearchResponse {
  query: string
  entities: Array<{
    id: string
    name: string
    entity_type: string
    description: string
    canonical_id: string | null
    source_chunk_id: string | null
  }>
  relationships: Array<{
    id: string
    source_entity_id: string
    target_entity_id: string
    relationship_type: string
    confidence: number
    source_chunk_id: string | null
  }>
}
