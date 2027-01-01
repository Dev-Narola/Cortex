/** Turns a message of the document status socket into a typed event. A message that is not valid gives null. */

import { type DocumentStatus, isDocumentStatus } from "@/lib/documents/status"
import type { IngestionStatusEvent } from "@/types/websocket"

function isDocumentId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0
}

function parseIngestionStatus(input: unknown): IngestionStatusEvent | null {
  if (!input || typeof input !== "object") return null
  const candidate = input as Record<string, unknown>

  if (candidate.type !== "ingestion.status") return null
  if (!isDocumentId(candidate.document_id)) return null
  if (!isDocumentStatus(candidate.status)) return null

  const timestamp =
    typeof candidate.timestamp === "number" && Number.isFinite(candidate.timestamp)
      ? candidate.timestamp
      : undefined

  return {
    type: "ingestion.status",
    document_id: candidate.document_id,
    status: candidate.status as DocumentStatus,
    timestamp,
  }
}

export function parseIngestionEvent(data: string): IngestionStatusEvent | null {
  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    return null
  }
  return parseIngestionStatus(raw)
}
