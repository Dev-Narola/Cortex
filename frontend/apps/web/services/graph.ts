/** Reads the knowledge graph: `/api/v1/graph`. */

import { getApiClient } from "@/lib/auth/api-client"

import type {
  KGEntity,
  KGNeighborResponse,
  KGRelationshipListResponse,
  KGSearchResponse,
} from "@/types/kg"

const entityPath = (id: string) => `/api/v1/graph/entities/${encodeURIComponent(id)}`

export function getEntity(id: string, signal?: AbortSignal) {
  return getApiClient().get<KGEntity>(entityPath(id), { signal })
}

/** The first 50 relationships of one entity. */
export function listEntityRelations(id: string, signal?: AbortSignal) {
  return getApiClient().get<KGRelationshipListResponse>("/api/v1/graph/relationships", {
    query: { entity_id: id },
    signal,
  })
}

/** The entities directly connected to one entity. */
export function listEntityNeighbors(id: string, signal?: AbortSignal) {
  return getApiClient().get<KGNeighborResponse>(`${entityPath(id)}/neighbors`, {
    query: { direction: "both" },
    signal,
  })
}

/** Searches the names of the entities. */
export function searchGraph(query: string, signal?: AbortSignal) {
  return getApiClient().get<KGSearchResponse>("/api/v1/graph/search", { query: { query }, signal })
}

/**
 * The start view of the graph: the first 150 entities by name and the 200 newest relationships,
 * as a search answer. `searchToGraph` drops a relationship when one of its entities is missing.
 */
export async function getGraphOverview(signal?: AbortSignal): Promise<KGSearchResponse> {
  const client = getApiClient()
  const [entities, relationships] = await Promise.all([
    client.get<{ items: KGSearchResponse["entities"] }>("/api/v1/graph/entities", {
      query: { limit: 150 },
      signal,
    }),
    client.get<{ items: KGSearchResponse["relationships"] }>("/api/v1/graph/relationships", {
      query: { limit: 200 },
      signal,
    }),
  ])
  return { query: "", entities: entities.items, relationships: relationships.items }
}
