/** Search the documents. Each passage stands in serif, with its document in the margin. */

"use client"

import { useQuery } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { type FormEvent, useState } from "react"

import { Button, EmptyState, ErrorState, Input, PageHeader, Skeleton, SourceMark } from "@cortex/ui"

import { useDocumentSelectionStore } from "@/components/documents/DocumentSelectionStore"
import { highlight } from "@/components/search/highlight"
import { searchKnowledge } from "@/services/search"

const LIMIT = 10

export function SearchView({ initialQuery }: { initialQuery: string }) {
  const router = useRouter()
  const openDetail = useDocumentSelectionStore((s) => s.openDetail)
  const [draft, setDraft] = useState(initialQuery)
  const [query, setQuery] = useState(initialQuery.trim())

  const search = useQuery({
    queryKey: ["search", query, LIMIT],
    queryFn: ({ signal }) => searchKnowledge(query, signal),
    enabled: query.length > 0,
    staleTime: 60_000,
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const q = draft.trim().slice(0, 2048)
    if (!q) return
    setQuery(q)
    router.replace(`/app/search?q=${encodeURIComponent(q)}` as never)
  }

  const results = search.data?.results ?? []

  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <PageHeader
        title="Search"
        description="Finds passages by their words and by their meaning, in every document that is ready."
      />

      <form
        onSubmit={onSubmit}
        // biome-ignore lint/a11y/useSemanticElements: <search> isn't announced by all screen readers yet; role="search" is
        role="search"
        className="flex max-w-[42rem] gap-2"
      >
        <label htmlFor="search-q" className="sr-only">
          Search your documents
        </label>
        <Input
          id="search-q"
          autoFocus
          size="lg"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={2048}
          placeholder="Words or a question"
          className="flex-1"
        />
        <Button type="submit" size="lg" disabled={!draft.trim() || search.isFetching}>
          {search.isFetching ? "Searching…" : "Search"}
        </Button>
      </form>

      <section aria-label="Results" aria-busy={search.isFetching}>
        {!query ? null : search.isLoading ? (
          <output className="block space-y-8" aria-label="Searching">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} size="h-24 w-full max-w-[42rem]" />
            ))}
          </output>
        ) : search.isError ? (
          <ErrorState
            title="Search failed"
            description="Check your connection and try again."
            retryLabel="Retry"
            onRetry={() => void search.refetch()}
          />
        ) : results.length === 0 ? (
          <EmptyState
            icon="SearchX"
            title="No matching passages"
            description="Try other words, or check that the document you expect is ready."
          />
        ) : (
          <>
            <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">
              {results.length} {results.length === 1 ? "passage" : "passages"} for “{query}”
            </p>
            <ol className="divide-y divide-border border-t border-foreground">
              {results.map((r, i) => (
                <li
                  key={r.chunk_id}
                  className="grid grid-cols-1 gap-x-10 gap-y-3 py-5 lg:grid-cols-[minmax(0,42rem)_minmax(0,14rem)]"
                >
                  <blockquote className="line-clamp-6 break-words font-serif leading-relaxed">
                    {highlight(r.content, query)}
                  </blockquote>
                  <div className="flex items-start gap-2 text-[0.8125rem] leading-5">
                    <SourceMark n={i + 1} className="mt-px" />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openDetail(r.document_id)}
                        className="cursor-pointer break-words rounded-sm text-left font-medium underline-offset-4 hover:text-brand-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {r.document_title ?? "Untitled document"}
                      </button>
                      <p className="text-xs text-faint">Passage {r.chunk_index + 1}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </div>
  )
}
