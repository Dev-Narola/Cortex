/** The user's own conversations: `/api/v1/conversations`. Somebody else's gives 404. */

import { getApiClient } from "@/lib/auth/api-client"
import type { Conversation, ConversationListResponse } from "@/types/conversation"

import { type WireConversation, toConversation } from "./mappers"

const conversationPath = (id: string) => `/api/v1/conversations/${encodeURIComponent(id)}`

/** The last changed first, without their messages. The API takes a limit of 1 to 200. */
export async function listConversations(
  limit: number,
  signal?: AbortSignal,
): Promise<ConversationListResponse> {
  const raw = await getApiClient().get<
    Omit<ConversationListResponse, "items"> & { items: WireConversation[] }
  >("/api/v1/conversations", { query: { limit }, signal })
  return { ...raw, items: raw.items.map(toConversation) }
}

/** With its newest 200 messages. */
export async function getConversation(id: string, signal?: AbortSignal): Promise<Conversation> {
  return toConversation(
    await getApiClient().get<WireConversation>(conversationPath(id), { signal }),
  )
}

/** The API needs a title of 1 to 512 characters. */
export async function createConversation(title: string): Promise<Conversation> {
  return toConversation(
    await getApiClient().post<WireConversation>("/api/v1/conversations", { title }),
  )
}

export async function renameConversation(id: string, title: string): Promise<Conversation> {
  return toConversation(
    await getApiClient().patch<WireConversation>(conversationPath(id), { title }),
  )
}

/** Deletes the messages too. */
export function deleteConversation(id: string) {
  return getApiClient().delete<void>(conversationPath(id))
}
