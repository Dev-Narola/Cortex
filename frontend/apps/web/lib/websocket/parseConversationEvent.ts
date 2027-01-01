/** Turns a message of the chat socket into a typed event. A message that is not valid gives null. */

import type { ConversationCitation, ConversationEvent } from "@/types/websocket"

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

function parseCitation(input: unknown): ConversationCitation | null {
  if (!input || typeof input !== "object") return null
  const c = input as Record<string, unknown>
  if (!isNonEmptyString(c.document_id)) return null
  if (!isNonEmptyString(c.chunk_id)) return null
  if (!isNonEmptyString(c.document_title)) return null
  if (!isFiniteNumber(c.chunk_index)) return null
  const score = isFiniteNumber(c.score) ? c.score : 0
  const result: ConversationCitation = {
    documentId: c.document_id,
    chunkId: c.chunk_id,
    documentTitle: c.document_title,
    chunkIndex: c.chunk_index,
    score,
  }
  if (typeof c.excerpt === "string") {
    result.excerpt = c.excerpt
  }
  return result
}

function parseMessageStart(input: unknown): ConversationEvent | null {
  if (!input || typeof input !== "object") return null
  const candidate = input as Record<string, unknown>
  if (candidate.type !== "message_start") return null
  if (!isNonEmptyString(candidate.message_id)) return null
  return {
    type: "message_start",
    messageId: candidate.message_id,
  }
}

function parseToken(input: unknown): ConversationEvent | null {
  if (!input || typeof input !== "object") return null
  const candidate = input as Record<string, unknown>
  if (candidate.type !== "token") return null
  if (typeof candidate.content !== "string") return null
  return {
    type: "token",
    content: candidate.content,
  }
}

function parseCitationEvent(input: unknown): ConversationEvent | null {
  if (!input || typeof input !== "object") return null
  const candidate = input as Record<string, unknown>
  if (candidate.type !== "citation") return null
  const citation = parseCitation(candidate.citation)
  if (!citation) return null
  return {
    type: "citation",
    citation,
  }
}

function parseMessageComplete(input: unknown): ConversationEvent | null {
  if (!input || typeof input !== "object") return null
  const candidate = input as Record<string, unknown>
  if (candidate.type !== "message_complete") return null
  if (!isNonEmptyString(candidate.message_id)) return null
  return {
    type: "message_complete",
    messageId: candidate.message_id,
  }
}

function parseError(input: unknown): ConversationEvent | null {
  if (!input || typeof input !== "object") return null
  const candidate = input as Record<string, unknown>
  if (candidate.type !== "error") return null
  if (!isNonEmptyString(candidate.code)) return null
  const result: { type: "error"; code: string; message?: string } = {
    type: "error",
    code: candidate.code,
  }
  if (typeof candidate.message === "string") {
    result.message = candidate.message
  }
  return result
}

export function parseConversationEvent(data: string): ConversationEvent | null {
  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    return null
  }
  return (
    parseMessageStart(raw) ??
    parseToken(raw) ??
    parseCitationEvent(raw) ??
    parseMessageComplete(raw) ??
    parseError(raw)
  )
}
