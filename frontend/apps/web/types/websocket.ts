/** What the server sends over its two sockets: document status and chat. */

import type { DocumentStatus } from "@/lib/documents/status"

export interface IngestionStatusEvent {
  type: "ingestion.status"
  document_id: string
  status: DocumentStatus
  /** Server time in epoch ms. Not used: `shouldApplyStatus` decides if an event is late. */
  timestamp?: number
}

export interface ConversationCitation {
  documentId: string
  chunkId: string
  documentTitle: string
  chunkIndex: number
  score: number
  excerpt?: string
}

/** The answer starts. It will be saved with this id. */
export interface ConversationMessageStartEvent {
  type: "message_start"
  messageId: string
}

/** The next piece of the answer, not the whole text so far. */
export interface ConversationTokenEvent {
  type: "token"
  content: string
}

/** One source. They come after the text, in the order of the numbers [1], [2]. */
export interface ConversationCitationEvent {
  type: "citation"
  citation: ConversationCitation
}

export interface ConversationMessageCompleteEvent {
  type: "message_complete"
  messageId: string
}

export interface ConversationErrorEvent {
  type: "error"
  /** For example `GENERATION_FAILED` or `RATE_LIMITED`. */
  code: string
  message?: string
}

export type ConversationEvent =
  | ConversationMessageStartEvent
  | ConversationTokenEvent
  | ConversationCitationEvent
  | ConversationMessageCompleteEvent
  | ConversationErrorEvent
