/** The search field over the graph. Every change searches; Escape clears. */

"use client"

import { Icon } from "@cortex/ui"

export interface GraphSearchProps {
  value: string
  onQuery: (query: string) => void
}

export function GraphSearch({ value, onQuery }: GraphSearchProps) {
  return (
    <search
      aria-label="Search the knowledge graph"
      data-testid="graph-search"
      className="flex h-10 items-center gap-2 rounded-md border border-input bg-background pl-3 text-sm focus-within:border-ring focus-within:ring-1 focus-within:ring-ring hover:border-foreground/50 [@media(pointer:coarse)]:h-11"
    >
      <Icon name="Search" size="sm" tone="muted" />
      <input
        type="search"
        name="graph-query"
        aria-label="Search knowledge graph"
        placeholder="Find a person, product, place…"
        value={value}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value !== "") {
            e.preventDefault()
            onQuery("")
          }
        }}
        className="h-full min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onQuery("")}
          aria-label="Clear search"
          className="flex h-full w-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <Icon name="X" size="sm" tone="current" />
        </button>
      ) : null}
    </search>
  )
}
