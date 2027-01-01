"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"

import { toast } from "@cortex/ui"

import { useAuthStore } from "@/lib/auth/store"

import { conversationsKeys } from "./conversationKeys"
import { useConversationStreamStore } from "./conversationStreamStore"

/**
 * Asks a question in an open conversation: starts the turn in the stream store, where the page
 * shows it at once and `useConversationStream` sends it. The server saves the question.
 * Returns false when nothing was sent, so the caller can keep the text.
 */
export function useSendMessage(conversationId: string): (content: string) => boolean {
  return (content) => {
    const store = useConversationStreamStore.getState()
    const status = store.streams.get(conversationId)?.status
    if (status === "sending" || status === "streaming") return false
    if (!useAuthStore.getState().accessToken) {
      toast({
        title: "Couldn't send your message",
        description: "You are signed out. Sign in and try again.",
        variant: "destructive",
      })
      return false
    }
    store.beginTurn(conversationId, content)
    return true
  }
}

/**
 * Load the saved answer when a turn ends, also when it failed: the server keeps partial
 * answers. Before ``message_start`` nothing is saved, so there is nothing to load.
 */
export function useInvalidateOnStreamEnd(conversationId: string): void {
  const qc = useQueryClient()
  const status = useConversationStreamStore((s) => s.streams.get(conversationId)?.status ?? "idle")
  const saved = useConversationStreamStore((s) =>
    Boolean(s.streams.get(conversationId)?.assistantMessageId),
  )

  useEffect(() => {
    if (saved && (status === "completed" || status === "error" || status === "interrupted")) {
      void qc.invalidateQueries({ queryKey: conversationsKeys.detail(conversationId) })
      // The list is sorted by the last message.
      void qc.invalidateQueries({ queryKey: conversationsKeys.lists })
    }
  }, [status, saved, qc, conversationId])
}
