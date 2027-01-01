/** States and colours of the graph, and the legend that explains them. */

import { readFileSync } from "node:fs"
import path from "node:path"

import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { GraphLegend } from "@/components/graph/graph-legend"
import { edgeToken, nodeStates, nodeToken, typeToken } from "@/components/graph/graph-style"
import type { GraphData } from "@/components/graph/types"

const node = (id: string, type = "concept") => ({
  id,
  label: id,
  type,
  position: [0, 0, 0] as [number, number, number],
})

// far - a - root - b
const graph: GraphData = {
  nodes: [node("root"), node("a"), node("b"), node("far")],
  edges: [
    { id: "e1", source: "root", target: "a" },
    { id: "e2", source: "b", target: "root" },
    { id: "e3", source: "a", target: "far" },
  ],
}

const states = (selected: string | null, edge: string | null = null) =>
  Object.fromEntries(nodeStates(graph, selected, edge))

describe("nodeStates", () => {
  it("leaves every entity as it is when nothing is selected", () => {
    expect(new Set(Object.values(states(null)))).toEqual(new Set(["default"]))
  })

  it("dims what is not connected to the selected entity", () => {
    expect(states("root")).toEqual({ root: "selected", a: "default", b: "default", far: "dimmed" })
  })

  it("dims what is not on the traced relation", () => {
    expect(states("root", "e1")).toEqual({
      root: "traced",
      a: "traced",
      b: "dimmed",
      far: "dimmed",
    })
  })
})

describe("colours", () => {
  // The enum EntityType of the backend.
  const TYPES = [
    "person",
    "organization",
    "technology",
    "project",
    "product",
    "location",
    "concept",
    "document",
  ]

  it("are tokens that exist, also for a type that is not known yet", () => {
    const css = readFileSync(
      path.resolve(process.cwd(), "../../packages/ui/src/styles/tokens.css"),
      "utf8",
    )
    const used = [...TYPES, "new_type"].map(typeToken)
    for (const token of [...used, edgeToken(true), edgeToken(false)]) {
      expect(css).toContain(`${token}:`)
    }
    expect(new Set(used).size).toBe(6)
  })

  it("show the selected and the traced entities in ink, the traced relation in the primary colour", () => {
    expect(nodeToken("selected", "person")).toBe("--foreground")
    expect(nodeToken("traced", "person")).toBe("--foreground")
    expect(nodeToken("dimmed", "Person")).toBe(typeToken("person"))
    expect(edgeToken(true)).toBe("--primary")
  })
})

it("the legend lists the types on screen, one entry per colour", () => {
  render(
    <GraphLegend
      nodes={[
        node("1", "technology"),
        node("2", "person"),
        node("3", "product"),
        node("4", "person"),
      ]}
    />,
  )
  expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "person",
    "product, technology",
  ])
})
