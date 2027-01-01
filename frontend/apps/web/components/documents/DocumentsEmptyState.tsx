/** Shown instead of the documents table while the workspace has no documents. */

"use client"

import type { ReactNode } from "react"

import { EmptyState } from "@cortex/ui"

export interface DocumentsEmptyStateProps {
  /** Opens the upload dialog. Left out for users who may not upload. */
  onUpload?: () => void
}

export function DocumentsEmptyState({ onUpload }: DocumentsEmptyStateProps): ReactNode {
  return (
    <EmptyState
      icon="FileText"
      title="No documents yet"
      description={
        onUpload
          ? "Upload a file or give the address of a web page. Cortex answers from it once it is indexed."
          : "Your role can read documents but not upload them. Ask a workspace admin to add some."
      }
      actionLabel={onUpload ? "Upload document" : undefined}
      onAction={onUpload}
    />
  )
}
