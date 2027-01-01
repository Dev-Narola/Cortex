/** Asks before a document is processed again. */

"use client"

import type { ReactNode } from "react"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from "@cortex/ui"

import { useReprocessDocument } from "@/hooks/documents"
import { toFrontendError } from "@/lib/http/errors"

export interface ReprocessDocumentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  documentId: string
  documentTitle: string
  /** Failed and pending documents are retried (`/retry`); indexed ones are reprocessed. */
  retry?: boolean
  /** Fired after a successful reprocess. */
  onReprocessed?: () => void
}

export function ReprocessDocumentDialog({
  open,
  onOpenChange,
  documentId,
  documentTitle,
  retry = false,
  onReprocessed,
}: ReprocessDocumentDialogProps): ReactNode {
  const reprocess = useReprocessDocument()
  const submitting = reprocess.isPending

  async function onConfirm() {
    try {
      await reprocess.mutateAsync({ id: documentId, retry })
      toast({
        title: "Document queued",
        description: `${documentTitle} will be processed again.`,
        variant: "success",
      })
      onReprocessed?.()
      onOpenChange(false)
    } catch (err) {
      toast({
        title: retry ? "Retry failed" : "Reprocess failed",
        description: toFrontendError(err).message,
        variant: "destructive",
      })
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!submitting) onOpenChange(next)
      }}
    >
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{retry ? "Retry document?" : "Reprocess document?"}</DialogTitle>
          <DialogDescription className="break-words">
            <span className="font-medium text-foreground">{documentTitle}</span>{" "}
            {retry
              ? "will be queued for processing again."
              : "will be processed again from the start. It may be missing from search until processing finishes."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={onConfirm} disabled={submitting}>
            {submitting ? (retry ? "Retrying…" : "Reprocessing…") : retry ? "Retry" : "Reprocess"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
