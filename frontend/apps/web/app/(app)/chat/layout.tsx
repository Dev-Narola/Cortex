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
    <div data-chat-shell className="flex h-full min-h-0 w-full overflow-hidden bg-background">
      <div data-chat-history-slot className="hidden w-64 shrink-0 md:flex">
        <ConversationHistory className="w-full" />
      </div>
      <div data-chat-main className="flex min-w-0 flex-1 flex-col">
        {children}
      </div>
    </div>
  )
}
