/**
 * The socket that reports document status: `/ws/ingestion?token=<jwt>`. It only passes events
 * on; `useIngestionStatus` compares them with the cached status and drops the stale ones.
 */

import { publicEnv } from "@cortex/config"

import { WebSocketClient, type WebSocketState } from "@/lib/websocket/client"
import { parseIngestionEvent } from "@/lib/websocket/parseEvent"
import type { IngestionStatusEvent } from "@/types/websocket"

export type IngestionListener = (event: IngestionStatusEvent) => void
export type IngestionStateListener = (state: WebSocketState) => void

export interface IngestionSocketOptions {
  accessToken: string
}

/** Browsers cannot set headers on a WebSocket, so the token goes in the query string. */
export function buildIngestionSocketUrl(accessToken: string): string {
  const base = publicEnv.NEXT_PUBLIC_WS_URL.replace(/\/+$/, "")
  const url = new URL(`${base}/ws/ingestion`)
  url.searchParams.set("token", accessToken)
  return url.toString()
}

export class IngestionSocket {
  private client: WebSocketClient
  private listeners = new Set<IngestionListener>()
  private stateListeners = new Set<IngestionStateListener>()

  constructor(options: IngestionSocketOptions) {
    this.client = new WebSocketClient({
      url: buildIngestionSocketUrl(options.accessToken),
      onStateChange: (state) => {
        for (const fn of this.stateListeners) fn(state)
      },
      onMessage: (data) => {
        const event = parseIngestionEvent(data)
        if (!event) {
          if (typeof console !== "undefined") {
            console.warn("[ingestionSocket] dropped malformed event:", data)
          }
          return
        }
        for (const fn of this.listeners) fn(event)
      },
      onError: (event) => {
        if (typeof console !== "undefined") {
          console.warn("[ingestionSocket] socket error", event)
        }
      },
    })
  }

  connect(): void {
    this.client.connect()
  }

  disconnect(): void {
    this.client.disconnect()
  }

  getState(): WebSocketState {
    return this.client.getState()
  }

  subscribe(listener: IngestionListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  subscribeState(listener: IngestionStateListener): () => void {
    this.stateListeners.add(listener)
    return () => {
      this.stateListeners.delete(listener)
    }
  }
}
