/** The processing state of a document, as a word and a tint. */

import { Badge, type BadgeProps } from "@cortex/ui"

import { type DocumentStatus, statusLabel } from "@/lib/documents/status"

const VARIANT: Record<DocumentStatus, BadgeProps["variant"]> = {
  pending: "default",
  parsing: "default",
  chunking: "default",
  embedding: "default",
  indexed: "success",
  failed: "error",
}

export interface DocumentStatusBadgeProps {
  status: DocumentStatus
  className?: string
}

export function DocumentStatusBadge({ status, className }: DocumentStatusBadgeProps) {
  return (
    <Badge variant={VARIANT[status]} className={className}>
      {statusLabel(status)}
    </Badge>
  )
}
