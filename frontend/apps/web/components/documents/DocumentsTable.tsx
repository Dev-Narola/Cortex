/** The documents, one per row. In a narrow space each row becomes two lines. */

"use client"

import { type ReactNode, useState } from "react"

import { Skeleton, Table, TableBody, TableHead, TableHeader, TableRow } from "@cortex/ui"

import { useCurrentUserRole } from "@/hooks/auth/useCurrentUserRole"
import type { Document } from "@/services/documents"

import { DocumentRow } from "./DocumentRow"
import { useDocumentSelectionStore } from "./DocumentSelectionStore"
import { ReprocessDocumentDialog } from "./actions/ReprocessDocumentDialog"

export function DocumentsTable({ documents }: { documents: Document[] }): ReactNode {
  const { selectedId, openDetail } = useDocumentSelectionStore()
  // The API refuses a retry from viewers.
  const canEdit = useCurrentUserRole() !== "viewer"
  const [retrying, setRetrying] = useState<Document | null>(null)

  return (
    // The rows reach a little past the text, so that their hover colour has an edge around it.
    <div className="@container -mx-3">
      <Table className="block table-fixed @3xl:table">
        <TableHeader className="hidden @3xl:table-header-group">
          <TableRow>
            <TableHead className="pl-3">Name</TableHead>
            <TableHead className="w-52">Status</TableHead>
            <TableHead className="w-32">Type</TableHead>
            <TableHead className="w-36">Added</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="block @3xl:table-row-group">
          {documents.map((doc) => (
            <DocumentRow
              key={doc.id}
              document={doc}
              isSelected={doc.id === selectedId}
              onOpen={openDetail}
              onRetry={canEdit ? setRetrying : undefined}
            />
          ))}
        </TableBody>
      </Table>

      {retrying ? (
        <ReprocessDocumentDialog
          open
          onOpenChange={(open) => {
            if (!open) setRetrying(null)
          }}
          documentId={retrying.id}
          documentTitle={retrying.title}
          retry
        />
      ) : null}
    </div>
  )
}

/** The shape of the table while the list loads. */
export function DocumentsTableSkeleton(): ReactNode {
  return (
    <output
      className="glass block divide-y divide-foreground/[0.07] rounded-2xl px-4 py-2 sm:px-6"
      aria-live="polite"
    >
      <span className="sr-only">Loading documents…</span>
      {["w-64", "w-48", "w-72", "w-56", "w-40", "w-60"].map((width) => (
        <div key={width} className="flex h-[3.25rem] items-center justify-between gap-6">
          <Skeleton size={`h-4 ${width}`} className="max-w-[60%]" />
          <Skeleton size="h-3 w-24" />
        </div>
      ))}
    </output>
  )
}
