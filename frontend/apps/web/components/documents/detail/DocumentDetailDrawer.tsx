/**
 * The drawer with one document: its state, facts and actions. Mounted once, in the app layout,
 * so that every page can open it.
 */

"use client"

import { type ReactNode, useState } from "react"

import {
  Button,
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  ErrorState,
  Icon,
  Skeleton,
  toast,
} from "@cortex/ui"

import { useCurrentUserRole } from "@/hooks/auth/useCurrentUserRole"
import { useDocument } from "@/hooks/documents"
import { type DocumentStatus, isInFlight } from "@/lib/documents/status"
import { toFrontendError } from "@/lib/http/errors"

import { DocumentIngestionProgress } from "../DocumentIngestionProgress"
import { useDocumentSelectionStore } from "../DocumentSelectionStore"
import { DocumentStatusBadge } from "../DocumentStatusBadge"
import { DeleteDocumentDialog } from "../actions/DeleteDocumentDialog"
import { ReprocessDocumentDialog } from "../actions/ReprocessDocumentDialog"
import { DocumentMetadata } from "./DocumentMetadata"

function explain(status: DocumentStatus, canEdit: boolean): string {
  if (status === "indexed") return "Cortex can answer from this document."
  if (status === "failed") {
    return canEdit
      ? "Processing failed. Retry, or delete the document and upload it again."
      : "Processing failed. Ask a member or an admin to retry."
  }
  if (status === "pending" && canEdit) {
    return "Waiting for its turn. If nothing happens for a while, press Retry."
  }
  return "Cortex can answer from this document when processing is finished."
}

function copyId(id: string) {
  navigator.clipboard?.writeText(id).then(
    () => toast({ title: "Document ID copied", description: id, variant: "success" }),
    () =>
      toast({
        title: "Couldn't copy the ID",
        description: "The browser did not allow it. Select the ID and copy it by hand.",
        variant: "destructive",
      }),
  )
}

export function DocumentDetailDrawer(): ReactNode {
  const { selectedId, closeDetail } = useDocumentSelectionStore()
  const { data, isLoading, isLoadingError, error, refetch } = useDocument(selectedId)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [reprocessOpen, setReprocessOpen] = useState(false)
  // The API refuses these actions for viewers.
  const canEdit = useCurrentUserRole() !== "viewer"
  // A pending document may have been lost before it reached the queue, so it can be retried too.
  const canRetry = data?.status === "failed" || data?.status === "pending"
  const busy = !canRetry && data?.status !== "indexed"

  const fe = isLoadingError ? toFrontendError(error) : null
  const notFound = fe?.kind === "not_found"

  return (
    <>
      <Drawer
        open={selectedId !== null}
        onOpenChange={(next) => {
          if (!next) closeDetail()
        }}
      >
        <DrawerContent side="right" widthClassName="sm:max-w-md" aria-describedby={undefined}>
          <DrawerHeader className="flex-row items-start justify-between gap-4 space-y-0">
            <DrawerTitle className="min-w-0 break-words leading-snug">
              {data?.title ?? "Document"}
            </DrawerTitle>
            <DrawerClose asChild>
              <Button
                variant="ghost"
                size="icon"
                className="-mr-2 -mt-1.5 shrink-0"
                aria-label="Close document details"
              >
                <Icon name="X" />
              </Button>
            </DrawerClose>
          </DrawerHeader>

          <DrawerBody>
            {isLoading ? (
              <output className="block space-y-4" aria-live="polite">
                <span className="sr-only">Loading document…</span>
                <Skeleton size="h-5 w-20" />
                <Skeleton size="h-4 w-3/4" />
                <Skeleton size="h-28 w-full" />
              </output>
            ) : fe ? (
              <ErrorState
                title={notFound ? "Document not found" : "Couldn't load this document"}
                description={
                  notFound
                    ? "It may have been deleted. Close this panel to go back to the list."
                    : fe.message
                }
                code={fe.status ? String(fe.status) : undefined}
                onRetry={() => void refetch()}
              />
            ) : data ? (
              <div className="space-y-6">
                <div className="space-y-2 text-sm">
                  {isInFlight(data.status) ? (
                    <DocumentIngestionProgress status={data.status} />
                  ) : (
                    <DocumentStatusBadge status={data.status} />
                  )}
                  <p className="text-muted-foreground">{explain(data.status, canEdit)}</p>
                </div>
                <DocumentMetadata
                  document={data}
                  idAction={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="ml-auto shrink-0"
                      aria-label="Copy ID"
                      onClick={() => copyId(data.id)}
                    >
                      <Icon name="Copy" />
                    </Button>
                  }
                />
              </div>
            ) : null}
          </DrawerBody>

          {data && canEdit ? (
            <DrawerFooter>
              <Button variant="ghost" onClick={() => setDeleteOpen(true)}>
                Delete
              </Button>
              <Button
                variant={data.status === "failed" ? "default" : "outline"}
                onClick={() => setReprocessOpen(true)}
                disabled={busy}
                title={busy ? "Available once processing finishes." : undefined}
              >
                {canRetry ? "Retry" : "Reprocess"}
              </Button>
            </DrawerFooter>
          ) : null}
        </DrawerContent>
      </Drawer>

      {data ? (
        <>
          <DeleteDocumentDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            documentId={data.id}
            documentTitle={data.title}
            onDeleted={closeDetail}
          />
          <ReprocessDocumentDialog
            open={reprocessOpen}
            onOpenChange={setReprocessOpen}
            documentId={data.id}
            documentTitle={data.title}
            retry={canRetry}
          />
        </>
      ) : null}
    </>
  )
}
