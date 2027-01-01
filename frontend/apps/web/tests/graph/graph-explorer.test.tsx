/** The graph page: the workspace graph, search, the selected entity, and failed requests. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@cortex/api-client"

import { GraphExplorer } from "@/components/graph/graph-explorer"
import { getApiClient } from "@/lib/auth/api-client"

vi.mock("@/lib/auth/api-client", () => ({ getApiClient: vi.fn() }))

const entity = (id: string, name: string, entity_type: string) => ({
  id,
  name,
  entity_type,
  description: "",
  canonical_id: null,
  source_chunk_id: null,
})
const cortex = entity("e1", "Cortex", "product")
const postgres = entity("e2", "Postgres", "technology")
const uses = {
  id: "r1",
  source_entity_id: "e1",
  target_entity_id: "e2",
  relationship_type: "uses",
  confidence: 0.9,
  source_chunk_id: null,
}

const get = vi.fn()

/** Answers like the API, for a workspace with these entities. */
function serve(entities: (typeof cortex)[]) {
  get.mockImplementation(async (url: string) => {
    if (url.endsWith("/graph/entities")) return { items: entities }
    if (url.endsWith("/graph/relationships")) return { items: entities.length ? [uses] : [] }
    if (url.endsWith("/neighbors")) return { entity_id: "e1", neighbors: [postgres] }
    if (url.endsWith("/graph/search")) {
      return { query: "", entities: [cortex], relationships: [] }
    }
    return cortex
  })
}

beforeEach(() => {
  vi.mocked(getApiClient).mockReturnValue({ get } as never)
  // The 3D view needs WebGL, so these tests look at a small screen.
  vi.stubGlobal("innerWidth", 500)
  serve([cortex, postgres])
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function renderExplorer() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <GraphExplorer />
    </QueryClientProvider>,
  )
}

describe("GraphExplorer", () => {
  it("opens on the graph of the workspace, with a legend", async () => {
    renderExplorer()
    expect(screen.getByRole("region", { name: /knowledge graph explorer/i })).toBeInTheDocument()
    expect(screen.getByRole("searchbox", { name: /search knowledge graph/i })).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Select Postgres" })).toBeInTheDocument()
    expect(screen.getByRole("list", { name: "Entity types" })).toHaveTextContent(
      "product, technology",
    )
    expect(screen.getByTestId("graph-2d-mode-notice")).toHaveTextContent(/simplified 2D view/i)
    expect(screen.queryByTestId("graph-node-detail")).toBeNull()
  })

  it("explains why there are no entities yet", async () => {
    serve([])
    renderExplorer()
    expect(await screen.findByText("No entities yet")).toBeInTheDocument()
  })

  it("shows a failed request as an error with a retry, not as an empty graph", async () => {
    get.mockRejectedValue(new ApiError(500, { message: "boom" }))
    renderExplorer()
    expect(await screen.findByText(/couldn't load the knowledge graph/i)).toBeInTheDocument()

    serve([cortex, postgres])
    await userEvent.click(screen.getByRole("button", { name: /try again/i }))
    expect(await screen.findByRole("button", { name: "Select Cortex" })).toBeInTheDocument()
  })

  it("finds an entity, shows its relations, and closes again", async () => {
    const user = userEvent.setup()
    renderExplorer()
    await user.type(screen.getByRole("searchbox"), "cor")
    const results = await screen.findByTestId("graph-search-results")
    await user.click(within(results).getByRole("button", { name: /cortex/i }))

    const panel = screen.getByTestId("graph-node-detail")
    await waitFor(() => expect(panel).toHaveTextContent("Cortex uses Postgres90%"))
    // The list would cover the graph.
    expect(screen.queryByTestId("graph-search-results")).toBeNull()

    await user.keyboard("{Escape}")
    expect(screen.queryByTestId("graph-node-detail")).toBeNull()
  })

  it("selects an entity in the graph", async () => {
    renderExplorer()
    await userEvent.click(await screen.findByRole("button", { name: "Select Cortex" }))
    expect(await screen.findByTestId("graph-node-detail-name")).toHaveTextContent("Cortex")
    expect(screen.getByTestId("graph-2d-node-e1")).toHaveAttribute("data-state", "selected")
  })
})
