/** A new conversation. It is created together with its first question. */

"use client"

import type { ReactNode } from "react"

import { ChatLayout } from "@/components/chat/ChatLayout"
import { useStartConversation } from "@/hooks/chat"

export function ChatView(): ReactNode {
  const { start, isPending } = useStartConversation()
  return (
    <ChatLayout title={null} messages={[]} conversationId="new" onSend={start} isBusy={isPending} />
  )
}
