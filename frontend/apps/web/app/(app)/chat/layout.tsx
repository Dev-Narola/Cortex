/** The list of conversations beside the open one. Kept mounted, so the list does not reload. */

"use client"

import type { ReactNode } from "react"

import { ConversationHistory } from "@/components/chat/history/ConversationHistory"

export default function ChatLayout({
  children,
}: {
  children: ReactNode
}): ReactNode {
  return (
    <div data-chat-shell className="flex h-full min-h-0 w-full gap-2">
      <div
        data-chat-history-slot
        className="glass hidden w-72 shrink-0 overflow-hidden rounded-2xl lg:flex"
      >
        <ConversationHistory className="w-full" />
      </div>
      <div
        data-chat-main
        className="glass flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl"
      >
        {children}
      </div>
    </div>
  )
}
