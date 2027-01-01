/** One conversation. Before the first question the field stands at the top, later at the bottom. */

"use client"

import { type ReactNode, useState } from "react"

import type { ActiveStream } from "@/hooks/chat/conversationStreamStore"
import type { Message } from "@/types/conversation"

import { ConversationHeader } from "./ConversationHeader"
import { MessageInput } from "./MessageInput"
import { MessageList } from "./MessageList"

export interface ChatLayoutProps {
  title?: string | null
  messages?: Message[]
  stream?: ActiveStream | null
  conversationId: string
  /** A turn is in flight. */
  isBusy?: boolean
  /** Called with a non-empty question. ``false`` puts the text back into the field. */
  onSend?: (value: string) => unknown
}

export function ChatLayout({
  title,
  messages = [],
  stream = null,
  conversationId,
  isBusy = false,
  onSend,
}: ChatLayoutProps): ReactNode {
  const [draft, setDraft] = useState("")

  async function handleSend(value: string) {
    setDraft("")
    if ((await onSend?.(value)) === false) setDraft(value)
  }

  const composer = (
    <MessageInput value={draft} onChange={setDraft} onSubmit={handleSend} disabled={isBusy} />
  )

  return (
    <div className="flex h-full min-h-0 flex-col" data-chat-layout>
      <ConversationHeader title={title} />
      {messages.length === 0 && (!stream || stream.status === "idle") ? (
        <div className="flex-1 overflow-y-auto px-4 pt-[12vh] sm:px-8">
          <div className="mx-auto max-w-[62.5rem]">
            <div className="max-w-[42rem]">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                What do you want to know?
              </h2>
              <p className="mt-2 mb-5 text-muted-foreground">
                Cortex answers from your documents and shows the passages it used.
              </p>
              {composer}
            </div>
          </div>
        </div>
      ) : (
        <>
          <MessageList
            messages={messages}
            stream={stream}
            conversationId={conversationId}
            isBusy={isBusy}
          />
          <div className="border-t border-border px-4 py-3 sm:px-8">
            <div className="mx-auto max-w-[62.5rem]">
              <div className="max-w-[42rem]">{composer}</div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
