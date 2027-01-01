/** The simplified graph view: an SVG with buttons for the entities. */

import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { GraphCanvas2D } from "@/components/graph/graph-canvas-2d"
import type { GraphData } from "@/components/graph/types"

const TEST_GRAPH: GraphData = {
  nodes: [
    { id: "n1", label: "Root", type: "person", position: [0, 0, 0] },
    { id: "n2", label: "Child 1", type: "project", position: [1, 0, 0] },
    { id: "n3", label: "Child 2", type: "document", position: [0, 1, 0] },
    { id: "n4", label: "Grandchild", type: "concept", position: [2, 1, 0] },
  ],
  edges: [
    { id: "e1", source: "n1", target: "n2" },
    { id: "e2", source: "n1", target: "n3" },
    { id: "e3", source: "n2", target: "n4" },
  ],
}

describe("GraphCanvas2D", () => {
  it("draws a button for every entity, also for those far from the selected one", () => {
    render(<GraphCanvas2D data={TEST_GRAPH} selectedNodeId="n1" onSelect={vi.fn()} />)
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(
      TEST_GRAPH.nodes.map((n) => `Select ${n.label}`),
    )
  })

  it("puts the selected entity in the middle and marks it", () => {
    render(<GraphCanvas2D data={TEST_GRAPH} selectedNodeId="n2" onSelect={vi.fn()} />)
    const selected = screen.getByTestId("graph-2d-node-n2")
    expect(selected).toHaveAttribute("transform", "translate(0, 0)")
    expect(selected).toHaveAttribute("data-state", "selected")
    expect(screen.getByTestId("graph-2d-node-n1")).toHaveAttribute("data-state", "default")
    expect(screen.getByTestId("graph-2d-node-n3")).toHaveAttribute("data-state", "dimmed")
  })

  it("starts from the best connected entity when nothing is selected", () => {
    render(<GraphCanvas2D data={TEST_GRAPH} selectedNodeId={null} onSelect={vi.fn()} />)
    expect(screen.getByTestId("graph-2d-node-n1")).toHaveAttribute("transform", "translate(0, 0)")
  })

  it("never puts two entities in the same place, in a graph with many", () => {
    const nodes = Array.from({ length: 150 }, (_, i) => ({
      id: `n${i}`,
      label: `Entity ${i}`,
      type: "concept",
      position: [0, 0, 0] as [number, number, number],
    }))
    render(<GraphCanvas2D data={{ nodes, edges: [] }} selectedNodeId={null} onSelect={vi.fn()} />)
    const places = screen
      .getAllByRole("button")
      .map((b) => (b.getAttribute("transform")?.match(/-?[\d.]+(e-\d+)?/g) ?? []).map(Number))
    for (const [i, [x = 0, y = 0]] of places.entries()) {
      for (const [x2 = 0, y2 = 0] of places.slice(i + 1)) {
        // Room for the dot and its name.
        expect(Math.hypot(x - x2, y - y2)).toBeGreaterThan(70)
      }
    }
  })

  it("calls onSelect when an entity is clicked", () => {
    const onSelect = vi.fn()
    render(<GraphCanvas2D data={TEST_GRAPH} selectedNodeId="n1" onSelect={onSelect} />)
    fireEvent.click(screen.getByTestId("graph-2d-node-n3"))
    expect(onSelect).toHaveBeenCalledWith("n3")
  })

  it("calls onEdgeSelect when a relation is clicked", () => {
    const onEdgeSelect = vi.fn()
    const { container } = render(
      <GraphCanvas2D
        data={TEST_GRAPH}
        selectedNodeId="n1"
        onSelect={vi.fn()}
        onEdgeSelect={onEdgeSelect}
      />,
    )
    const lines = container.querySelectorAll("svg line")
    expect(lines.length).toBe(TEST_GRAPH.edges.length)
    fireEvent.click(lines[0] as Element)
    expect(onEdgeSelect).toHaveBeenCalledWith("e1")
  })

  it("marks both ends of the traced relation", () => {
    render(
      <GraphCanvas2D data={TEST_GRAPH} selectedNodeId="n1" activeEdgeId="e1" onSelect={vi.fn()} />,
    )
    const state = (id: string) => screen.getByTestId(`graph-2d-node-${id}`).dataset.state
    expect([state("n1"), state("n2"), state("n3")]).toEqual(["traced", "traced", "dimmed"])
  })

  it("draws nothing, and does not crash, when there is no data", () => {
    render(
      <GraphCanvas2D data={{ nodes: [], edges: [] }} selectedNodeId={null} onSelect={vi.fn()} />,
    )
    expect(screen.queryAllByRole("button")).toEqual([])
  })

  it("gives every entity an area that a finger can hit", () => {
    const { container } = render(
      <GraphCanvas2D data={TEST_GRAPH} selectedNodeId="n1" onSelect={vi.fn()} />,
    )
    const areas = [...container.querySelectorAll('circle[fill="transparent"]')]
    expect(areas).toHaveLength(TEST_GRAPH.nodes.length)
    for (const area of areas) expect(Number(area.getAttribute("r"))).toBeGreaterThanOrEqual(22)
  })
})
