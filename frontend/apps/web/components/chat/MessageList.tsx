/** The conversation: each question with a strong line above it, its answer below. */

"use client"

import { type ReactNode, useEffect, useRef } from "react"

import { cn } from "@cortex/ui"

import type { ActiveStream } from "@/hooks/chat/conversationStreamStore"
import type { Message } from "@/types/conversation"

import { Answer } from "./Answer"
import { InterruptedBanner } from "./InterruptedBanner"
import { MessageActions } from "./MessageActions"

const NEAR_BOTTOM_PX = 80

export interface MessageListProps {
  messages: Message[]
  stream: ActiveStream | null
  conversationId: string
  /** A turn is in flight: the actions below the answers are off. */
  isBusy: boolean
}

export function MessageList({
  messages,
  stream,
  conversationId,
  isBusy,
}: MessageListProps): ReactNode {
  const scrollRef = useRef<HTMLDivElement>(null)
  const nearBottom = useRef(true)

  // Follow a growing answer, unless the reader has scrolled up.
  useEffect(() => {
    const el = scrollRef.current
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight
  })

  const isActive = stream?.status === "sending" || stream?.status === "streaming"
  // Keep the turn on screen until the saved answer is in the list. The question is saved first.
  const isSaved = messages.some((m) => m.id === stream?.assistantMessageId)
  const last = messages.at(-1)
  const question = isSaved ? null : stream?.question
  const isQuestionSaved = last?.role === "user" && last.content === question

  return (
    <div
      ref={scrollRef}
      onScroll={(e) => {
        const el = e.currentTarget
        nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
      }}
      className="@container flex-1 overflow-y-auto px-4 sm:px-8"
      aria-label="Conversation messages"
    >
      <div className="mx-auto flex max-w-[62.5rem] flex-col pb-10">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <Question key={m.id} content={m.content} isFirst={i === 0} />
          ) : (
            <article key={m.id} aria-label="Answer" data-role={m.role} className="pt-3">
              <Answer content={m.content} citations={m.citations ?? []}>
                <MessageActions
                  content={m.content}
                  isBusy={isBusy}
                  conversationId={conversationId}
                  question={messages.slice(0, i).findLast((q) => q.role === "user")?.content}
                />
              </Answer>
            </article>
          ),
        )}
        {question && !isQuestionSaved ? (
          <Question content={question} isFirst={messages.length === 0} />
        ) : null}
        {stream && (isActive || (stream.content && !isSaved)) ? (
          <article
            aria-label="Answer"
            aria-busy={isActive}
            data-streaming={isActive}
            className="pt-3"
          >
            {isActive ? (
              <output className={stream.content ? "sr-only" : "text-muted-foreground"}>
                {stream.content ? "Cortex is answering." : "Looking in your documents…"}
              </output>
            ) : null}
            {stream.content ? (
              <Answer
                content={stream.content}
                citations={stream.citations.map((c, n) => ({
                  ...c,
                  excerpt: c.excerpt ?? null,
                  index: n + 1,
                }))}
                isActive={isActive}
              />
            ) : null}
          </article>
        ) : null}
        {stream?.status === "interrupted" && stream.question ? (
          <InterruptedBanner conversationId={conversationId} content={stream.question} />
        ) : null}
      </div>
    </div>
  )
}

function Question({ content, isFirst }: { content: string; isFirst: boolean }) {
  return (
    <article
      aria-label="Question"
      data-role="user"
      className={cn("border-t border-foreground pt-3", isFirst ? "mt-6 sm:mt-8" : "mt-10")}
    >
      <p
        className={cn(
          "max-w-[42rem] whitespace-pre-wrap break-words text-foreground",
          content.length > 280 ? "text-base" : "text-lg font-semibold leading-snug",
        )}
      >
        {content}
      </p>
    </article>
  )
}
