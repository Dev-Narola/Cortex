/**
 * Owns the socket of the open conversation: one per conversation, shared between mounts,
 * closed on the last unmount. `useSendMessage` puts the turn in the store as "sending";
 * this hook sends it and copies every event back into the store.
 */

"use client"

import { useEffect, useRef } from "react"

import { refreshSession } from "@/lib/auth/api-client"
import { useAuthStore } from "@/lib/auth/store"
import { ConversationSocket } from "@/lib/websocket/conversation-client"

import {
  type ActiveStream,
  EMPTY_STREAM,
  useConversationStreamStore,
} from "./conversationStreamStore"

export interface UseConversationStreamResult {
  stream: ActiveStream
  isBusy: boolean
  error: { code: string; message?: string } | null
}

interface SocketEntry {
  socket: ConversationSocket
  refCount: number
}

const socketRegistry = new Map<string, SocketEntry>()

function acquire(conversationId: string): SocketEntry {
  const existing = socketRegistry.get(conversationId)
  if (existing) {
    existing.refCount += 1
    return existing
  }
  const socket = new ConversationSocket({
    conversationId,
    getAccessToken: () => useAuthStore.getState().accessToken,
  })
  const store = useConversationStreamStore.getState()
  socket.subscribe((event) => store.applyEvent(conversationId, event))
  socket.subscribeState((state) => {
    // Does nothing unless a turn is still running.
    if (state === "closing" || state === "closed") {
      store.markInterrupted(conversationId, "The connection closed before the answer finished.")
    }
  })
  const entry: SocketEntry = { socket, refCount: 1 }
  socketRegistry.set(conversationId, entry)
  return entry
}

function release(conversationId: string): void {
  const entry = socketRegistry.get(conversationId)
  if (!entry) return
  entry.refCount -= 1
  // Not at once: React may mount again right away (Strict Mode), and a turn must survive that.
  setTimeout(() => {
    if (entry.refCount > 0) return
    entry.socket.disconnect()
    if (socketRegistry.get(conversationId) === entry) socketRegistry.delete(conversationId)
  })
}

/** Test-only: disconnect and forget every socket. */
export function _resetConversationSockets(): void {
  for (const entry of socketRegistry.values()) entry.socket.disconnect()
  socketRegistry.clear()
}

/** Send one question, with a fresh token if the old one has expired. */
async function deliver(
  socket: ConversationSocket,
  conversationId: string,
  content: string,
): Promise<void> {
  // The server only checks the token when the socket opens.
  if (!useAuthStore.getState().isAuthenticated()) await refreshSession()
  if (!useAuthStore.getState().isAuthenticated() || !socket.sendMessage(content)) {
    useConversationStreamStore
      .getState()
      .markInterrupted(conversationId, "Couldn't reach Cortex. Check your connection.")
  }
}

export function useConversationStream(conversationId: string | null): UseConversationStreamResult {
  // Only signed in or not: a new token must not close the socket during an answer.
  const signedIn = useAuthStore((s) => s.accessToken !== null)
  const stream = useConversationStreamStore((s) =>
    conversationId ? s.streams.get(conversationId) : undefined,
  )
  const entryRef = useRef<SocketEntry | null>(null)

  useEffect(() => {
    if (!conversationId || !signedIn) return
    entryRef.current = acquire(conversationId)
    return () => {
      entryRef.current = null
      release(conversationId)
    }
  }, [conversationId, signedIn])

  useEffect(() => {
    const entry = entryRef.current
    if (!conversationId || !entry || stream?.status !== "sending") return
    const question = useConversationStreamStore.getState().takeQuestion(conversationId)
    if (question !== null) void deliver(entry.socket, conversationId, question)
  }, [stream?.status, conversationId])

  const active: ActiveStream = stream ?? { ...EMPTY_STREAM, conversationId: conversationId ?? "" }
  return {
    stream: active,
    isBusy: active.status === "sending" || active.status === "streaming",
    error: active.error,
  }
}
