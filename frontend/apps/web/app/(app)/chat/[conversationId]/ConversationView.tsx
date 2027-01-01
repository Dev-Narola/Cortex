/** An open conversation: its messages, the live answer, and the composer. */

"use client"

import { type ReactNode, useEffect, useRef } from "react"

import { toast } from "@cortex/ui"

import { ChatErrorState } from "@/components/chat/ChatErrorState"
import { ChatLayout } from "@/components/chat/ChatLayout"
import { ConversationSkeleton } from "@/components/chat/ConversationSkeleton"
import {
  useConversation,
  useConversationStream,
  useInvalidateOnStreamEnd,
  useSendMessage,
} from "@/hooks/chat"
import { toFrontendError } from "@/lib/http/errors"

export interface ConversationViewProps {
  conversationId: string
}

export function ConversationView({ conversationId }: ConversationViewProps): ReactNode {
  const { data, isLoading, isLoadingError, error, refetch } = useConversation(conversationId)

  const stream = useConversationStream(conversationId)
  useInvalidateOnStreamEnd(conversationId)
  const send = useSendMessage(conversationId)

  // An error from before this visit was already shown.
  const shownBefore = useRef(stream.error)
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on code+message so one error toasts once, not on every new error object
  useEffect(() => {
    // An interrupted answer has its own banner with a Retry button.
    if (stream.error === shownBefore.current) return
    shownBefore.current = null
    if (stream.error && stream.error.code !== "INTERRUPTED") {
      toast({
        title: titleForErrorCode(stream.error.code),
        description: stream.error.message ?? "Cortex couldn't complete this response.",
        variant: "destructive",
      })
    }
  }, [stream.error?.code, stream.error?.message])

  if (isLoading) {
    return <ConversationSkeleton />
  }

  // A failed refetch must not take the messages and the draft off the screen.
  if (isLoadingError) {
    return (
      <div className="px-4 pt-8 sm:px-8">
        <ChatErrorState
          onRetry={() => {
            void refetch()
          }}
          message={toFrontendError(error).message}
        />
      </div>
    )
  }

  return (
    <ChatLayout
      title={data?.title ?? "Conversation"}
      messages={data?.messages ?? []}
      stream={stream.stream}
      conversationId={conversationId}
      isBusy={stream.isBusy}
      onSend={send}
    />
  )
}

/** A title for each error code the chat socket sends. */
function titleForErrorCode(code: string): string {
  switch (code) {
    case "UNAUTHORIZED":
      return "Your session has expired. Sign in again."
    case "RATE_LIMITED":
      return "You have reached a usage limit"
    case "FORBIDDEN":
      return "You don't have access to this conversation"
    case "PERSISTENCE_FAILED":
      return "Couldn't save your message"
    case "BAD_REQUEST":
      return "Your message was rejected"
    default:
      return "Cortex couldn't complete this response"
  }
}
