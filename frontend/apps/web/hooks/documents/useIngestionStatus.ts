/**
 * Keeps the cached document statuses up to date: from the ingestion socket, or by refetching
 * every 5 seconds while the socket is down and a document is still being processed.
 */

"use client"

import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import { useAuthStore } from "@/lib/auth/store"
import { isInFlight, shouldApplyStatus } from "@/lib/documents/status"
import type { WebSocketState } from "@/lib/websocket/client"
import type { Document } from "@/services/documents"
import { IngestionSocket, type IngestionStateListener } from "@/services/documents/ingestionSocket"
import type { IngestionStatusEvent } from "@/types/websocket"

export interface UseIngestionStatusResult {
  /** "polling": the socket is down and the documents are refetched on a timer. */
  connectionState: WebSocketState
}

/** The text in `ConnectionIndicator` names this interval. */
const INGESTION_POLL_INTERVAL_MS = 5_000

/** How many documents in the cached lists are not yet "indexed" or "failed". */
function countInFlightDocs(qc: QueryClient): number {
  let count = 0
  const queries = qc.getQueryCache().findAll({ queryKey: ["documents"], type: "all" })
  for (const q of queries) {
    const k = q.queryKey
    // `["documents", id]` holds one document, not a list.
    if (k.length === 2 && typeof k[1] === "string") continue
    const data = q.state.data as { items?: Document[] } | undefined
    if (!data || !Array.isArray(data.items)) continue
    for (const doc of data.items) {
      if (isInFlight(doc.status)) count += 1
    }
  }
  return count
}

// One socket for the whole app, shared by every mounted hook.
let sharedSocket: IngestionSocket | null = null
let sharedToken: string | null = null
let refCount = 0

function ensureSocket(accessToken: string): IngestionSocket {
  if (!sharedSocket || sharedToken !== accessToken) {
    if (sharedSocket) {
      sharedSocket.disconnect()
    }
    sharedSocket = new IngestionSocket({ accessToken })
    sharedToken = accessToken
  }
  return sharedSocket
}

function patchDetailCache(qc: QueryClient, event: IngestionStatusEvent): void {
  const key = ["documents", event.document_id]
  const current = qc.getQueryData<Document>(key)
  if (!current) return
  if (!shouldApplyStatus(current.status, event.status)) return
  qc.setQueryData<Document>(key, {
    ...current,
    status: event.status,
  })
}

function patchListCache(qc: QueryClient, event: IngestionStatusEvent): void {
  interface ListData {
    items: Document[]
    total: number
    limit: number
    offset: number
  }
  const queries = qc.getQueryCache().findAll({ queryKey: ["documents"], type: "all" })
  for (const q of queries) {
    const k = q.queryKey
    // One document, not a list.
    if (k.length === 2 && typeof k[1] === "string") continue

    const data = q.state.data as ListData | undefined
    if (!data || !Array.isArray(data.items)) continue
    const idx = data.items.findIndex((d: Document) => d.id === event.document_id)
    const item = data.items[idx]
    if (!item) continue
    if (!shouldApplyStatus(item.status, event.status)) continue
    const nextItems = data.items.slice()
    nextItems[idx] = { ...item, status: event.status }
    qc.setQueryData(q.queryKey, { ...data, items: nextItems })
  }
}

export function useIngestionStatus(): UseIngestionStatusResult {
  const qc = useQueryClient()
  const accessToken = useAuthStore((s) => s.accessToken)
  // What the socket reports. The returned state can also be "polling".
  const [wsState, setWsState] = useState<WebSocketState>("idle")
  const [inFlightCount, setInFlightCount] = useState(0)

  useEffect(() => {
    if (!accessToken) {
      setWsState("closed")
      return
    }

    const socket = ensureSocket(accessToken)

    const onState: IngestionStateListener = (next) => {
      setWsState(next)
      // The socket sends only what happens from now on.
      if (next === "open") void qc.invalidateQueries({ queryKey: ["documents"] })
    }
    const offState = socket.subscribeState(onState)
    // Another mount may have opened the shared socket already.
    setWsState(socket.getState())

    const onEvent = (event: IngestionStatusEvent) => {
      patchDetailCache(qc, event)
      patchListCache(qc, event)
    }
    const offEvent = socket.subscribe(onEvent)

    refCount += 1
    if (refCount === 1) {
      socket.connect()
    }

    return () => {
      offState()
      offEvent()
      refCount = Math.max(0, refCount - 1)
      if (refCount === 0) {
        socket.disconnect()
        sharedSocket = null
        sharedToken = null
      }
    }
  }, [accessToken, qc])

  // Count again on every cache change, so an upload starts the polling.
  useEffect(() => {
    if (!accessToken) {
      setInFlightCount(0)
      return
    }
    setInFlightCount(countInFlightDocs(qc))
    const unsubscribe = qc.getQueryCache().subscribe((event) => {
      if (event.type === "updated" || event.type === "added" || event.type === "removed") {
        setInFlightCount(countInFlightDocs(qc))
      }
    })
    return unsubscribe
  }, [qc, accessToken])

  // Poll only while the socket is down and a document is being processed.
  useEffect(() => {
    const isSocketUp = wsState === "open" || wsState === "connecting" || wsState === "closing"
    if (!accessToken || isSocketUp || inFlightCount === 0) return
    const refetch = () => void qc.invalidateQueries({ queryKey: ["documents"] })
    refetch()
    const timer = setInterval(refetch, INGESTION_POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [wsState, inFlightCount, accessToken, qc])

  const connectionState: WebSocketState =
    wsState === "open" || wsState === "connecting" || wsState === "closing"
      ? wsState
      : inFlightCount > 0 && (wsState === "closed" || wsState === "idle")
        ? "polling"
        : wsState

  return { connectionState }
}
