/**
 * Starts a conversation with its first question and opens its page, where
 * `useConversationStream` sends the question. A failure shows a toast.
 */

"use client"

import { toast } from "@cortex/ui"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useCallback } from "react"

import { toFrontendError } from "@/lib/http/errors"
import type { Conversation } from "@/types/conversation"

import { conversationsKeys } from "./conversationKeys"
import { useConversationStreamStore } from "./conversationStreamStore"
import { useCreateConversation } from "./useConversations"

/** The server's limit for one question. */
export const MAX_QUESTION_CHARS = 8000

export function useStartConversation(): {
  /** ``false`` when nothing was sent, so the caller can keep the text. */
  start: (question: string) => Promise<boolean>
  isPending: boolean
} {
  const router = useRouter()
  const qc = useQueryClient()
  const create = useCreateConversation()

  const start = useCallback(
    async (question: string) => {
      const value = question.trim()
      if (!value || create.isPending) return false
      if (value.length > MAX_QUESTION_CHARS) {
        toast({
          title: "Your question is too long",
          description: `Shorten it to ${MAX_QUESTION_CHARS.toLocaleString("en-US")} characters.`,
          variant: "destructive",
        })
        return false
      }
      try {
        // Spread first, so the cut never splits an emoji.
        const title = [...value].slice(0, 80).join("")
        const conversation = await create.mutateAsync(title)
        // So that its page opens without a request.
        qc.setQueryData<Conversation>(conversationsKeys.detail(conversation.id), {
          ...conversation,
          messages: [],
        })
        useConversationStreamStore.getState().beginTurn(conversation.id, value)
        router.push(`/chat/${conversation.id}` as never)
        return true
      } catch (err) {
        toast({
          title: "Couldn't send your message",
          description: toFrontendError(err).message,
          variant: "destructive",
        })
        return false
      }
    },
    [create, qc, router],
  )

  return { start, isPending: create.isPending }
}
