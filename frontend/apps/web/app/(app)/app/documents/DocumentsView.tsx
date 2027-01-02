/** The documents page: what Cortex can answer from, and what is still on its way or stuck. */

"use client"

import { useEffect, useMemo, useState } from "react"

import { Button, Icon, PageHeader } from "@cortex/ui"

import { ConnectionIndicator } from "@/components/documents/ConnectionIndicator"
import { DocumentErrorState } from "@/components/documents/DocumentErrorState"
import { DocumentToolbar } from "@/components/documents/DocumentToolbar"
import { DocumentsEmptyState } from "@/components/documents/DocumentsEmptyState"
import { DocumentsTable, DocumentsTableSkeleton } from "@/components/documents/DocumentsTable"
import { UploadDocumentModal } from "@/components/documents/upload/UploadDocumentModal"
import { useCurrentUserRole } from "@/hooks/auth/useCurrentUserRole"
import { useDocuments, useIngestionStatus } from "@/hooks/documents"
import {
  type DocumentSort,
  type DocumentStatusFilter,
  filterDocuments,
  matchesStatus,
} from "@/lib/documents/filter"

/** The API's page-size ceiling; search, filter and sort apply to these rows. */
const PAGE = 200

export function DocumentsView() {
  const { data, isLoadingError, error, refetch } = useDocuments({ limit: PAGE })
  const { connectionState } = useIngestionStatus()
  // The API refuses uploads from viewers, so they get no upload button.
  const canUpload = useCurrentUserRole() !== "viewer"
  const [uploadOpen, setUploadOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState<DocumentStatusFilter>("all")
  const [sort, setSort] = useState<DocumentSort>("newest")
  // The dashboard links to `/app/documents?upload=1`.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("upload") === "1") setUploadOpen(true)
  }, [])

  const items = data?.items ?? []
  const visible = useMemo(
    () => filterDocuments(items, { query, status, sort }),
    [items, query, status, sort],
  )
  const count = (filter: DocumentStatusFilter) =>
    items.filter((d) => matchesStatus(d.status, filter)).length
  const openUpload = canUpload ? () => setUploadOpen(true) : undefined

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        title="Documents"
        description="Cortex answers from the documents in this list, as soon as they are indexed."
        actions={
          isLoadingError ? null : (
            <>
              <ConnectionIndicator state={connectionState} />
              {openUpload ? (
                <Button onClick={openUpload} aria-label="Upload documents" className="ml-2">
                  <Icon name="Upload" tone="current" />
                  Upload
                </Button>
              ) : null}
            </>
          )
        }
      />

      {isLoadingError ? (
        <DocumentErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <DocumentsTableSkeleton />
      ) : items.length === 0 ? (
        <DocumentsEmptyState onUpload={openUpload} />
      ) : (
        <div className="glass rounded-2xl p-4 sm:p-6">
          <DocumentToolbar
            query={query}
            onQueryChange={setQuery}
            status={status}
            onStatusChange={setStatus}
            counts={{
              all: items.length,
              indexed: count("indexed"),
              processing: count("processing"),
              failed: count("failed"),
            }}
            sort={sort}
            onSortChange={setSort}
          />
          {visible.length === 0 ? (
            <div className="flex flex-col items-start gap-3 pt-8 pb-4">
              <p className="text-sm text-muted-foreground">No documents match these filters.</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("")
                  setStatus("all")
                }}
              >
                Clear filters
              </Button>
            </div>
          ) : (
            <DocumentsTable documents={visible} />
          )}
          {data.total > items.length ? (
            <p className="pt-4 text-xs text-muted-foreground">
              These are the {items.length} newest of {data.total} documents. Search and filters
              apply to them only.
            </p>
          ) : null}
        </div>
      )}

      {canUpload ? <UploadDocumentModal open={uploadOpen} onOpenChange={setUploadOpen} /> : null}
    </div>
  )
}
