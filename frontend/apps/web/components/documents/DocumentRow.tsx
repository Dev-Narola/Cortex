/** One document: a table row, or two lines when the table is narrow. */

"use client"

import type { ReactNode } from "react"

import { Button, TableCell, TableRow, cn } from "@cortex/ui"

import { isInFlight, statusLabel } from "@/lib/documents/status"
import { formatDate, formatDateTime } from "@/lib/utils/format"
import type { Document } from "@/services/documents"

import { DocumentIngestionProgress } from "./DocumentIngestionProgress"
import { DocumentStatusBadge } from "./DocumentStatusBadge"
import { fileType } from "./format"

export interface DocumentRowProps {
  document: Document
  isSelected: boolean
  onOpen: (id: string) => void
  /** Left out for users who may not change documents. */
  onRetry?: (document: Document) => void
}

const SECOND_LINE = "row-start-2 p-0 @3xl:px-4 @3xl:py-3"

export function DocumentRow({
  document,
  isSelected,
  onOpen,
  onRetry,
}: DocumentRowProps): ReactNode {
  const { id, title, mime_type: mime, status, created_at: added } = document

  return (
    <TableRow
      state={isSelected ? "selected" : "default"}
      aria-selected={isSelected || undefined}
      onClick={() => onOpen(id)}
      interactive
      className={cn(
        "group grid grid-cols-[auto_auto_1fr] items-center gap-x-3 gap-y-1.5 px-3 py-3 @3xl:table-row",
        isSelected && "hover:bg-brand-soft",
      )}
    >
      <TableCell className="col-span-3 min-w-0 p-0 @3xl:py-3 @3xl:pl-3 @3xl:pr-4">
        {/* No handler of its own: its click reaches the row, which opens the document once. */}
        <button
          type="button"
          title={title}
          className="block max-w-full cursor-pointer truncate rounded-sm text-left text-[0.9375rem] font-medium text-foreground underline-offset-4 group-hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {title}
        </button>
      </TableCell>

      <TableCell className={SECOND_LINE}>
        {isInFlight(status) ? (
          <DocumentIngestionProgress status={status} />
        ) : status === "failed" ? (
          <span className="flex items-center gap-2">
            <DocumentStatusBadge status={status} />
            {onRetry ? (
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-3"
                aria-label={`Retry ${title}`}
                onClick={(e) => {
                  e.stopPropagation()
                  onRetry(document)
                }}
              >
                Retry
              </Button>
            ) : null}
          </span>
        ) : (
          <span className="text-muted-foreground">{statusLabel(status)}</span>
        )}
      </TableCell>

      <TableCell className={cn(SECOND_LINE, "truncate text-muted-foreground")} title={mime}>
        {fileType(mime)}
      </TableCell>

      <TableCell className={cn(SECOND_LINE, "tabular whitespace-nowrap text-muted-foreground")}>
        <time dateTime={added} title={formatDateTime(added)}>
          {formatDate(added)}
        </time>
      </TableCell>
    </TableRow>
  )
}
