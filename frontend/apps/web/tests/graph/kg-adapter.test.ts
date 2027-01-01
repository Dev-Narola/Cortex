/** From API responses to the nodes and edges that are drawn. */

import { describe, expect, it } from "vitest"

import { searchToGraph, toGraph } from "@/components/graph/kg-to-graph"
import type { KGSearchResponse } from "@/types/kg"

function entity(id: string, type = "concept") {
  return {
    id,
    name: `Entity ${id}`,
    entity_type: type,
    description: "",
    canonical_id: null,
    source_chunk_id: null,
  }
}

function relation(id: string, source: string, target: string) {
  return {
    id,
    source_entity_id: source,
    target_entity_id: target,
    relationship_type: "uses",
    confidence: 0.9,
    source_chunk_id: null,
  }
}

function response(
  ids: string[],
  relationships: KGSearchResponse["relationships"] = [],
): KGSearchResponse {
  return { query: "", entities: ids.map((id) => entity(id)), relationships }
}

describe("toGraph", () => {
  it("puts the entity in the middle and its neighbours around it", () => {
    const { nodes, edges } = toGraph({
      root: entity("root", "person"),
      relations: [relation("r1", "root", "a")],
      neighbors: [entity("a"), entity("b")],
    })
    expect(nodes[0]).toEqual({
      id: "root",
      label: "Entity root",
      type: "person",
      position: [0, 0, 0],
    })
    for (const { position } of nodes.slice(1)) {
      expect(Math.hypot(...position)).toBeGreaterThan(0.5)
    }
    expect(edges).toEqual([{ id: "r1", source: "root", target: "a", relationType: "uses" }])
  })

  it("draws the entity once when it is also among its neighbours", () => {
    const { nodes } = toGraph({
      root: entity("root"),
      relations: [],
      neighbors: [entity("root"), entity("a")],
    })
    expect(nodes.map((n) => n.id)).toEqual(["root", "a"])
  })

  it("leaves out relations to entities that were not loaded", () => {
    const { edges } = toGraph({
      root: entity("root"),
      relations: [relation("r1", "root", "a"), relation("r2", "root", "ghost")],
      neighbors: [entity("a")],
    })
    expect(edges.map((e) => e.id)).toEqual(["r1"])
  })

  it("gives the same places for the same entities, in any order", () => {
    const places = (...ids: string[]) => {
      const { nodes } = toGraph({
        root: entity("root"),
        relations: [],
        neighbors: ids.map((id) => entity(id)),
      })
      return Object.fromEntries(nodes.map((n) => [n.id, n.position]))
    }
    expect(places("a", "b", "c")).toEqual(places("c", "a", "b"))
  })
})

describe("searchToGraph", () => {
  it("puts the best connected entity nearest to the middle", () => {
    const { nodes } = searchToGraph(
      response(["a", "b", "hub"], [relation("r1", "a", "hub"), relation("r2", "b", "hub")]),
    )
    expect(nodes[0]?.id).toBe("hub")
  })

  it("leaves out relations whose ends are not in the response", () => {
    expect(searchToGraph(response(["a"], [relation("r1", "a", "missing")])).edges).toEqual([])
  })

  it("keeps a large graph inside the view of the camera", () => {
    const { nodes } = searchToGraph(response(Array.from({ length: 1000 }, (_, i) => `n${i}`)))
    for (const { position } of nodes) expect(Math.hypot(...position)).toBeLessThanOrEqual(16.1)
  })

  it("draws nothing for an empty response", () => {
    expect(searchToGraph(response([]))).toEqual({ nodes: [], edges: [] })
  })
})
