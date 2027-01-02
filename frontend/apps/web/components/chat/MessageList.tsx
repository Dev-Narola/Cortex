/** The conversation: each question in a dark bubble on the right, its answer below. */

"use client"

import { type ReactNode, useEffect, useRef } from "react"

import { Skeleton, Thinking, cn } from "@cortex/ui"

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
            <article key={m.id} aria-label="Answer" data-role={m.role} className="pt-6">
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
            className="pt-6"
          >
            {isActive ? (
              // One element for both, so that a screen reader says the change.
              <Thinking className={stream.content ? "sr-only" : undefined}>
                {stream.content ? "Cortex is answering." : "Looking in your documents…"}
              </Thinking>
            ) : null}
            {isActive && !stream.content ? (
              <div className="mt-5 max-w-[42rem] space-y-3">
                <Skeleton size="h-3.5 w-11/12" />
                <Skeleton size="h-3.5 w-full" />
                <Skeleton size="h-3.5 w-3/5" />
              </div>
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
      className={cn("flex animate-rise-in justify-end", isFirst ? "mt-5 sm:mt-8" : "mt-12")}
    >
      <p
        className={cn(
          "max-w-[min(36rem,92%)] whitespace-pre-wrap break-words rounded-[1.5rem] rounded-br-md bg-primary px-5 py-3 text-primary-foreground",
          content.length > 280 ? "text-base" : "text-lg leading-snug tracking-[-0.01em]",
        )}
      >
        {content}
      </p>
    </article>
  )
}
