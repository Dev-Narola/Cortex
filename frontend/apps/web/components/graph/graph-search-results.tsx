/** The entities that match, below the search field. Choosing one puts it in the middle. */

"use client"

import type { ReactNode } from "react"

import type { KGSearchResponse } from "@/types/kg"

import { TypeDot } from "./graph-legend"

const MAX_RESULTS = 8

export interface GraphSearchResultsProps {
  /** Null when the search failed. */
  results: KGSearchResponse | null
  error: boolean
  onSelect: (id: string) => void
}

const SURFACE = "mt-1 rounded-xl border border-border-strong bg-popover shadow-lg"

export function GraphSearchResults({
  results,
  error,
  onSelect,
}: GraphSearchResultsProps): ReactNode {
  if (error) {
    return (
      <p role="alert" className={`${SURFACE} p-3 text-sm text-error`}>
        The search failed. Change the text to try again.
      </p>
    )
  }
  const entities = results?.entities ?? []
  if (entities.length === 0) {
    return (
      <output className={`${SURFACE} block p-3 text-sm text-muted-foreground`}>
        No entity has this in its name.
      </output>
    )
  }
  return (
    <ul
      aria-label="Search results"
      data-testid="graph-search-results"
      className={`${SURFACE} overflow-hidden p-1`}
    >
      {entities.slice(0, MAX_RESULTS).map((entity) => (
        <li key={entity.id}>
          <button
            type="button"
            onClick={() => onSelect(entity.id)}
            data-testid={`graph-search-result-${entity.id}`}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11"
          >
            <TypeDot type={entity.entity_type} />
            <span className="min-w-0 flex-1 truncate">{entity.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground first-letter:uppercase">
              {entity.entity_type}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
