/**
 * The socket for one conversation: `/ws/conversations/{id}?token=<jwt>`.
 *
 * It opens when a question is sent and never reconnects by itself: a half-sent answer
 * cannot be resumed, so a drop is shown to the user, and the next question connects again.
 */

import { publicEnv } from "@cortex/config"

import { WebSocketClient, type WebSocketState } from "@/lib/websocket/client"
import { parseConversationEvent } from "@/lib/websocket/parseConversationEvent"
import type { ConversationEvent } from "@/types/websocket"

export type ConversationEventListener = (event: ConversationEvent) => void
export type ConversationStateListener = (state: WebSocketState) => void

export interface ConversationSocketOptions {
  conversationId: string
  /** Read at every connect, so a new connection uses the newest token. */
  getAccessToken: () => string | null
}

/** Browsers cannot set headers on a WebSocket, so the token goes in the query string. */
export function buildConversationSocketUrl(conversationId: string, accessToken: string): string {
  const base = publicEnv.NEXT_PUBLIC_WS_URL.replace(/\/+$/, "")
  const url = new URL(`${base}/ws/conversations/${encodeURIComponent(conversationId)}`)
  url.searchParams.set("token", accessToken)
  return url.toString()
}

export class ConversationSocket {
  private client: WebSocketClient
  private listeners = new Set<ConversationEventListener>()
  private stateListeners = new Set<ConversationStateListener>()
  private closedByUser = false

  constructor({ conversationId, getAccessToken }: ConversationSocketOptions) {
    this.client = new WebSocketClient({
      url: () => buildConversationSocketUrl(conversationId, getAccessToken() ?? ""),
      maxReconnectAttempts: 1,
      onStateChange: (state) => {
        for (const fn of this.stateListeners) fn(state)
      },
      onMessage: (data) => {
        const event = parseConversationEvent(data)
        if (!event) {
          console.warn("[conversationSocket] dropped malformed event:", data)
          return
        }
        for (const fn of this.listeners) fn(event)
      },
    })
  }

  connect(): void {
    this.closedByUser = false
    this.client.reset()
    this.client.connect()
  }

  /** Close for good. The last state reaches the listeners before they are dropped. */
  disconnect(): void {
    this.closedByUser = true
    this.client.disconnect()
    this.listeners.clear()
    this.stateListeners.clear()
  }

  /** Send a question, connecting first if needed. False when it cannot be sent. */
  sendMessage(content: string): boolean {
    if (!content.trim() || this.closedByUser) return false
    this.connect()
    this.client.send(JSON.stringify({ type: "message", content }))
    return this.client.getState() !== "closed"
  }

  getState(): WebSocketState {
    return this.client.getState()
  }

  subscribe(listener: ConversationEventListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  subscribeState(listener: ConversationStateListener): () => void {
    this.stateListeners.add(listener)
    return () => {
      this.stateListeners.delete(listener)
    }
  }
}
