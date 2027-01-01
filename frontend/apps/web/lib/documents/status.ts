/** The steps of document processing, and the rule for status events that arrive late. */

export const DOCUMENT_STATUSES = [
  "pending",
  "parsing",
  "chunking",
  "embedding",
  "indexed",
  "failed",
] as const

export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number]

const STATUS_ORDER: Record<DocumentStatus, number> = {
  pending: 0,
  parsing: 1,
  chunking: 2,
  embedding: 3,
  indexed: 4,
  failed: 5,
}

/** Percent for the progress bar. The backend sends no percentage. */
const STATUS_PROGRESS: Record<DocumentStatus, number> = {
  pending: 0,
  parsing: 25,
  chunking: 50,
  embedding: 75,
  indexed: 100,
  failed: 0,
}

export function statusProgress(s: DocumentStatus): number {
  return STATUS_PROGRESS[s]
}

/** False for a late or repeated event, which would move the document back to an earlier step. */
export function shouldApplyStatus(current: DocumentStatus, next: DocumentStatus): boolean {
  if (next === "failed") return current !== "failed"
  // A finished document starts again, perhaps in another tab or for a colleague.
  if (!isInFlight(current)) return next === "pending" || next === "parsing"
  return STATUS_ORDER[next] > STATUS_ORDER[current]
}

const STATUS_LABEL: Record<DocumentStatus, string> = {
  pending: "Pending",
  parsing: "Parsing",
  chunking: "Chunking",
  embedding: "Embedding",
  indexed: "Indexed",
  failed: "Failed",
}

export function statusLabel(s: DocumentStatus): string {
  return STATUS_LABEL[s]
}

/** True while the document is waiting or being processed. */
export function isInFlight(s: DocumentStatus): boolean {
  return s === "pending" || s === "parsing" || s === "chunking" || s === "embedding"
}

export function isDocumentStatus(value: unknown): value is DocumentStatus {
  return typeof value === "string" && (DOCUMENT_STATUSES as readonly string[]).includes(value)
}
