/**
 * The graph page: the canvas with the search field over it, and the selected entity beside it.
 * Before a search or a selection it shows the entities of the whole workspace.
 */

"use client"

import dynamic from "next/dynamic"
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"

import { EmptyState, ErrorState, Thinking, cn } from "@cortex/ui"

import {
  useKGEntity,
  useKGEntityNeighbors,
  useKGEntityRelations,
  useKGOverview,
  useKGSearch,
} from "@/hooks/graph"
import { useGraphCapability } from "@/lib/graph/graph-capability"
import { toFrontendError } from "@/lib/http/errors"

import { GraphCanvas2D } from "./graph-canvas-2d"
import { GraphLegend } from "./graph-legend"
import { GraphNodeDetail } from "./graph-node-detail"
import { GraphSearch } from "./graph-search"
import { GraphSearchResults } from "./graph-search-results"
import { searchToGraph, toGraph } from "./kg-to-graph"

const GraphCanvas = dynamic(() => import("./graph-canvas").then((m) => m.GraphCanvas), {
  ssr: false,
  loading: GraphLoadingNote,
})

/** How many entities `getGraphOverview` asks for, in order of their names. */
const OVERVIEW_LIMIT = 150

function GraphLoadingNote() {
  return <Thinking className="h-full justify-center">Loading the graph…</Thinking>
}

export function GraphExplorer() {
  const [searchTerm, setSearchTerm] = useState("")
  const query = useDeferredValue(searchTerm).trim()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeEdgeId, setActiveEdgeId] = useState<string | null>(null)
  const capability = useGraphCapability()

  const search = useKGSearch(query)
  const overview = useKGOverview(!query && !selectedId)
  const entity = useKGEntity(selectedId)
  const relations = useKGEntityRelations(selectedId)
  const neighbors = useKGEntityNeighbors(selectedId)

  const selectedGraph = useMemo(
    () =>
      entity.data && relations.data && neighbors.data
        ? toGraph({
            root: entity.data,
            relations: relations.data.items,
            neighbors: neighbors.data.neighbors,
          })
        : null,
    [entity.data, relations.data, neighbors.data],
  )
  const searchGraph = useMemo(
    () => (search.data ? searchToGraph(search.data) : null),
    [search.data],
  )
  const overviewGraph = useMemo(
    () => (overview.data?.entities.length ? searchToGraph(overview.data) : null),
    [overview.data],
  )
  const wanted = selectedId ? selectedGraph : query.length > 1 ? searchGraph : overviewGraph
  // While a request runs, the graph that was on screen stays.
  const lastGraph = useRef(wanted)
  if (wanted) lastGraph.current = wanted
  const graph = lastGraph.current
  const isOverview = graph !== null && graph === overviewGraph
  const nameById = useMemo(
    () => new Map(neighbors.data?.neighbors.map((n) => [n.id, n.name])),
    [neighbors.data],
  )

  const select = useCallback((id: string | null) => {
    setSelectedId(id)
    setActiveEdgeId(null)
    // Closes the list of results, which would cover the graph.
    if (id) setSearchTerm("")
  }, [])
  const section = useRef<HTMLElement>(null)
  const close = useCallback(() => {
    select(null)
    // The panel had the focus. Not the search field, which would open a phone's keyboard.
    section.current?.focus()
  }, [select])

  // The entity was deleted since the graph was drawn.
  useEffect(() => {
    if ((entity.error as { status?: number } | null)?.status === 404) close()
  }, [entity.error, close])

  const canvasProps = {
    selectedNodeId: selectedId,
    activeEdgeId,
    onSelect: select,
    onEdgeSelect: setActiveEdgeId,
  }

  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label="Knowledge graph explorer"
      data-testid="graph-explorer"
      data-capability={capability}
      className="flex h-full min-h-[28rem] flex-col gap-2 outline-none lg:flex-row"
    >
      <h1 className="sr-only">Knowledge graph</h1>
      <div className="glass flex min-h-0 min-w-0 flex-1 flex-col rounded-2xl">
        <div className="relative min-h-0 flex-1">
          {/* Cuts the picture at the corners, but not the list of results, which may be longer. */}
          <div className="absolute inset-0 overflow-hidden rounded-2xl">
            {graph ? (
              capability === "3d" ? (
                <GraphCanvas data={graph} {...canvasProps} />
              ) : capability === "2d" ? (
                <GraphCanvas2D data={graph} {...canvasProps} />
              ) : null
            ) : overview.isError ? (
              <ErrorState
                className="mx-4 mt-20 max-w-xl sm:mx-6"
                title="Couldn't load the knowledge graph"
                description={toFrontendError(overview.error).message}
                onRetry={() => void overview.refetch()}
              />
            ) : overview.data ? (
              <EmptyState
                className="mx-4 mt-20 max-w-xl sm:mx-6"
                icon="Network"
                title="No entities yet"
                description="Cortex looks for people, products and other entities in the background, after a document is indexed. Upload a document, then come back."
              />
            ) : overview.isLoading || search.isLoading ? (
              <GraphLoadingNote />
            ) : null}
          </div>

          <div className="absolute left-4 right-4 top-4 z-10 sm:left-6 sm:right-auto sm:w-80">
            <GraphSearch value={searchTerm} onQuery={setSearchTerm} />
            {query && (search.data || search.isError) ? (
              <GraphSearchResults
                results={search.data ?? null}
                error={search.isError}
                onSelect={select}
              />
            ) : null}
          </div>
        </div>

        {graph ? (
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-x-8 gap-y-1.5 border-t border-foreground/[0.07] px-4 py-2.5 text-xs text-muted-foreground sm:px-6",
              // On a small screen the selected entity needs the room.
              selectedId && "hidden lg:flex",
            )}
          >
            <GraphLegend nodes={graph.nodes} />
            <p>
              {isOverview && graph.nodes.length >= OVERVIEW_LIMIT
                ? `These are the first ${OVERVIEW_LIMIT} entities by name. Search finds the others. `
                : null}
              {capability === "2d" ? (
                <span data-testid="graph-2d-mode-notice">
                  Simplified 2D view. Choose an entity to see its relations.
                </span>
              ) : (
                "Choose an entity to see its relations. Drag to turn, scroll to zoom."
              )}
            </p>
          </div>
        ) : null}
      </div>

      {selectedId ? (
        <GraphNodeDetail
          // A new entity starts a new panel, which takes the focus.
          key={selectedId}
          entity={entity.data ?? null}
          error={entity.error}
          onRetry={() => void entity.refetch()}
          relations={relations.data?.items ?? []}
          relationsLoading={relations.isLoading || neighbors.isLoading}
          // Each relation takes its name from the neighbour list, so the panel needs both.
          relationsError={relations.isError || neighbors.isError}
          onRetryRelations={() => {
            void relations.refetch()
            void neighbors.refetch()
          }}
          nameById={nameById}
          onSelect={select}
          onClose={close}
        />
      ) : null}
    </section>
  )
}
