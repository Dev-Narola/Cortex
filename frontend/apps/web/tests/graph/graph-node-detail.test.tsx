/** GraphNodeDetail: the selected entity, its relations by name, errors and closing. */

import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { GraphNodeDetail, type GraphNodeDetailProps } from "@/components/graph/graph-node-detail"
import type { KGEntity, KGRelationship } from "@/types/kg"

const sampleEntity: KGEntity = {
  id: "cortex",
  tenant_id: "t1",
  name: "Cortex",
  entity_type: "technology",
  description: "An AI platform.",
  properties: {},
  canonical_id: null,
  source_chunk_id: null,
  created_at: "2025-01-01T00:00:00.000Z",
  updated_at: "2025-01-01T00:00:00.000Z",
}

const sampleRelations: KGRelationship[] = [
  {
    id: "r1",
    tenant_id: "t1",
    source_entity_id: "cortex",
    target_entity_id: "search",
    relationship_type: "uses",
    confidence: 0.92,
    properties: {},
    source_chunk_id: "c1",
    created_at: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "r2",
    tenant_id: "t1",
    source_entity_id: "docs",
    target_entity_id: "cortex",
    relationship_type: "depends_on",
    confidence: 0.74,
    properties: {},
    source_chunk_id: "c2",
    created_at: "2025-01-01T00:00:00.000Z",
  },
]

const nameById = new Map([["search", "Hybrid search"]])

function renderPanel(props: Partial<GraphNodeDetailProps> = {}) {
  const handlers = { onClose: vi.fn(), onSelect: vi.fn() }
  render(
    <GraphNodeDetail
      entity={sampleEntity}
      relations={[]}
      nameById={nameById}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

describe("GraphNodeDetail", () => {
  it("shows name, type and description, and takes the focus", () => {
    renderPanel()
    expect(screen.getByRole("heading", { level: 2, name: "Cortex" })).toBeInTheDocument()
    expect(screen.getByTestId("graph-node-detail-type")).toHaveTextContent("technology")
    expect(screen.getByTestId("graph-node-detail-description")).toHaveTextContent("An AI platform.")
    expect(screen.getByRole("button", { name: /close node detail/i })).toHaveFocus()
  })

  it("can be closed while the entity loads", () => {
    const { onClose } = renderPanel({ entity: null })
    expect(screen.getByText(/loading entity/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: /close node detail/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("offers a retry when the entity fails to load", () => {
    const onRetry = vi.fn()
    renderPanel({ entity: null, error: new Error("boom"), onRetry })
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn't load this entity/i)
    fireEvent.click(screen.getByRole("button", { name: /try again/i }))
    expect(onRetry).toHaveBeenCalled()
  })

  it("reads each relation as a sentence, in its direction, with its confidence", () => {
    renderPanel({ relations: sampleRelations })
    expect(screen.getByTestId("graph-relation-r1")).toHaveTextContent(
      "Cortex uses Hybrid search92%",
    )
    expect(screen.getByTestId("graph-relation-r2")).toHaveTextContent(
      "Unnamed entity depends on Cortex74%",
    )
  })

  it("leads to the connected entity", () => {
    const { onSelect } = renderPanel({ relations: sampleRelations })
    fireEvent.click(screen.getByRole("button", { name: "Hybrid search" }))
    expect(onSelect).toHaveBeenCalledWith("search")
  })

  it("says when there are no relations", () => {
    renderPanel()
    expect(screen.getByText(/not connected to another entity/i)).toBeInTheDocument()
  })

  it("keeps the entity and offers a retry when only the relations fail", () => {
    const onRetryRelations = vi.fn()
    renderPanel({ relationsError: true, onRetryRelations })
    expect(screen.getByRole("heading", { name: "Cortex" })).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn't load the relations/i)
    fireEvent.click(screen.getByRole("button", { name: /retry/i }))
    expect(onRetryRelations).toHaveBeenCalled()
  })

  it("closes on Escape, unless the search field used it", () => {
    const { onClose } = renderPanel()
    const used = new KeyboardEvent("keydown", { key: "Escape", cancelable: true })
    used.preventDefault()
    fireEvent(window, used)
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
