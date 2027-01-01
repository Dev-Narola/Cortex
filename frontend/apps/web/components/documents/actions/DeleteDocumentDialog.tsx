/** Asks before a document is deleted. The list changes only after the server confirms it. */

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

import { useDeleteDocument } from "@/hooks/documents"
import { toFrontendError } from "@/lib/http/errors"

export interface DeleteDocumentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  documentId: string
  documentTitle: string
  /** Fired after a successful delete. */
  onDeleted?: () => void
}

export function DeleteDocumentDialog({
  open,
  onOpenChange,
  documentId,
  documentTitle,
  onDeleted,
}: DeleteDocumentDialogProps): ReactNode {
  const deletion = useDeleteDocument()
  const submitting = deletion.isPending

  async function onConfirm() {
    try {
      await deletion.mutateAsync(documentId)
      toast({ title: "Document deleted", description: documentTitle, variant: "success" })
      onDeleted?.()
      onOpenChange(false)
    } catch (err) {
      toast({
        title: "Couldn't delete the document",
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
          <DialogTitle>Delete document?</DialogTitle>
          <DialogDescription className="break-words">
            <span className="font-medium text-foreground">{documentTitle}</span> will be removed for
            everyone in the workspace. This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={submitting}>
            {submitting ? "Deleting…" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
