/**
 * The current turn of each conversation: the question, and the answer as it arrives. Saved
 * messages are in the query cache, where a refetch would drop a question that is not saved yet.
 */

import { create } from "zustand"

import type { ConversationCitation, ConversationEvent } from "@/types/websocket"

export type StreamStatus =
  | "idle"
  | "sending" // waiting for `message_start`
  | "streaming" // the answer arrives
  | "completed" // `message_complete` received
  | "interrupted" // the connection closed before the end
  | "error" // the server reported an error

export interface ActiveStream {
  conversationId: string
  /** From `message_start`. The saved answer gets the same id. */
  assistantMessageId: string | null
  content: string
  /** In the order of the [1], [2] markers in the text. */
  citations: ConversationCitation[]
  status: StreamStatus
  /** An interrupted turn has one too, with the code `INTERRUPTED`. */
  error: { code: string; message?: string } | null
  question: string | null
  /** The stream hook has taken the question to send it. */
  isSent: boolean
}

export const EMPTY_STREAM: ActiveStream = {
  conversationId: "",
  assistantMessageId: null,
  content: "",
  citations: [],
  status: "idle",
  error: null,
  question: null,
  isSent: false,
}

interface ConversationStreamState {
  /** By conversation id. */
  streams: Map<string, ActiveStream>

  /** Does nothing while a turn is in flight: a conversation has one turn at a time. */
  beginTurn: (conversationId: string, question: string) => void
  applyEvent: (conversationId: string, event: ConversationEvent) => void
  /** Keeps the partial answer. Does nothing when no turn is in flight. */
  markInterrupted: (conversationId: string, reason?: string) => void
  /** The question of a new turn, to send it. Null the second time, so it is sent once. */
  takeQuestion: (conversationId: string) => string | null
  /** For tests. */
  resetAll: () => void
}

export const useConversationStreamStore = create<ConversationStreamState>((set, get) => ({
  streams: new Map(),

  beginTurn: (conversationId, question) => {
    set((s) => {
      const current = s.streams.get(conversationId)
      if (current && (current.status === "sending" || current.status === "streaming")) {
        return s
      }
      const nextStreams = new Map(s.streams)
      nextStreams.set(conversationId, {
        ...EMPTY_STREAM,
        conversationId,
        status: "sending",
        question,
      })
      return { streams: nextStreams }
    })
  },

  applyEvent: (conversationId, event) => {
    set((s) => {
      const current = s.streams.get(conversationId) ?? { ...EMPTY_STREAM, conversationId }
      let next: ActiveStream = current
      switch (event.type) {
        case "message_start":
          next = {
            ...current,
            assistantMessageId: event.messageId,
            status: "streaming",
          }
          break
        case "token":
          next = {
            ...current,
            content: current.content + event.content,
          }
          break
        case "citation":
          next = {
            ...current,
            citations: [...current.citations, event.citation],
          }
          break
        case "message_complete":
          next = {
            ...current,
            status: "completed",
          }
          break
        case "error":
          next = {
            ...current,
            status: "error",
            error: {
              code: event.code,
              ...(event.message !== undefined ? { message: event.message } : {}),
            },
          }
          break
      }
      const nextStreams = new Map(s.streams)
      nextStreams.set(conversationId, next)
      return { streams: nextStreams }
    })
  },

  markInterrupted: (conversationId, reason) => {
    set((s) => {
      const current = s.streams.get(conversationId)
      if (!current) return s
      if (current.status !== "sending" && current.status !== "streaming") {
        return s
      }
      const nextStreams = new Map(s.streams)
      nextStreams.set(conversationId, {
        ...current,
        status: "interrupted",
        error: {
          code: "INTERRUPTED",
          ...(reason !== undefined ? { message: reason } : {}),
        },
      })
      return { streams: nextStreams }
    })
  },

  takeQuestion: (conversationId) => {
    const turn = get().streams.get(conversationId)
    if (turn?.status !== "sending" || turn.isSent) return null
    set((s) => ({ streams: new Map(s.streams).set(conversationId, { ...turn, isSent: true }) }))
    return turn.question
  },

  resetAll: () => {
    set(() => ({
      streams: new Map(),
    }))
  },
}))
