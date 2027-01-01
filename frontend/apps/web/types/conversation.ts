/** Conversations and messages in camelCase. `services/conversations/mappers.ts` converts them from the API. */

import type { Citation } from "./citation"

export type MessageRole = "user" | "assistant"

export interface Message {
  id: string
  conversationId: string
  role: MessageRole
  content: string
  tokenCount: number
  /** The passages of the answer, in the order of the numbers [1], [2] in the text. */
  retrievedChunkIds: string[]
  modelName: string | null
  /** The sources of a saved answer. Deleted ones are missing. */
  citations?: Citation[]
  createdAt: string
}

export interface Conversation {
  id: string
  tenantId: string
  userId: string
  title: string
  summary: string | null
  createdAt: string
  updatedAt: string
  /** Only when one conversation is read, not in the list. */
  messages?: Message[]
}

export interface ConversationListResponse {
  items: Conversation[]
  total: number
  limit: number
  offset: number
}
