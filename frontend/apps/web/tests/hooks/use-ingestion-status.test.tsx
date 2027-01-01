/** useIngestionStatus: socket events update the cached documents; without a socket it polls. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useIngestionStatus } from "@/hooks/documents/useIngestionStatus"
import { useAuthStore } from "@/lib/auth/store"
import type { Document } from "@/services/documents"

class FakeSocket {
  static instances: FakeSocket[] = []
  static reset() {
    FakeSocket.instances = []
  }
  url: string
  closed = false
  private listeners = new Map<string, Array<(e: unknown) => void>>()
  constructor(url: string) {
    this.url = url
    FakeSocket.instances.push(this)
  }
  addEventListener(name: string, cb: (e: unknown) => void): void {
    if (!this.listeners.has(name)) this.listeners.set(name, [])
    this.listeners.get(name)!.push(cb)
  }
  removeEventListener(): void {}
  send(): void {}
  close(): void {
    this.closed = true
    this.dispatch("close", { code: 1000 })
  }
  dispatch(name: string, payload: unknown): void {
    for (const cb of this.listeners.get(name) ?? []) cb(payload)
  }
}

beforeEach(() => {
  FakeSocket.reset()
  vi.stubGlobal(
    "WebSocket",
    vi.fn((url: string) => new FakeSocket(url)) as unknown as typeof WebSocket,
  )
  useAuthStore.setState({
    accessToken: "tok-1",
    hydrated: true,
    restored: true,
    isRestoring: false,
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  useAuthStore.getState().clear()
})

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
}

function makeDoc(overrides: Partial<Document> = {}): Document {
  return {
    id: "d-1",
    title: "Quarterly Plan.pdf",
    mime_type: "application/pdf",
    status: "pending",
    created_at: "2025-01-01T00:00:00.000Z",
    ...overrides,
  }
}

function dispatchEvent(
  sock: FakeSocket,
  payload: { type: string; document_id: string; status?: string; timestamp?: number },
): void {
  sock.dispatch("message", { data: JSON.stringify(payload) })
}

describe("useIngestionStatus", () => {
  it("opens a connection on first mount and exposes the state", async () => {
    const qc = new QueryClient()
    const { result, unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })

    expect(FakeSocket.instances).toHaveLength(1)
    expect(FakeSocket.instances[0]!.url).toContain("/ws/ingestion")
    expect(FakeSocket.instances[0]!.url).toContain("token=tok-1")

    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    await waitFor(() => expect(result.current.connectionState).toBe("open"))
    unmount()
  })

  it("loads the documents again when the socket opens, for events it missed", () => {
    const qc = new QueryClient()
    const invalidate = vi.spyOn(qc, "invalidateQueries")
    renderHook(() => useIngestionStatus(), { wrapper: makeWrapper(qc) })
    expect(invalidate).not.toHaveBeenCalled()
    act(() => FakeSocket.instances[0]!.dispatch("open", {}))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["documents"] })
  })

  it("patches the list cache when an event arrives", async () => {
    const qc = new QueryClient()
    qc.setQueryData(["documents", { limit: 50, offset: 0 }], {
      items: [makeDoc({ id: "d-1", status: "pending" })],
      total: 1,
      limit: 50,
      offset: 0,
    })

    const { unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    act(() => {
      dispatchEvent(FakeSocket.instances[0]!, {
        type: "ingestion.status",
        document_id: "d-1",
        status: "parsing",
      })
    })
    await waitFor(() => {
      const data = qc.getQueryData<{
        items: Document[]
      }>(["documents", { limit: 50, offset: 0 }])
      expect(data?.items[0]?.status).toBe("parsing")
    })
    unmount()
  })

  it("patches the detail cache", async () => {
    const qc = new QueryClient()
    qc.setQueryData(["documents", "d-1"], makeDoc({ status: "pending" }))

    const { unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    act(() => {
      dispatchEvent(FakeSocket.instances[0]!, {
        type: "ingestion.status",
        document_id: "d-1",
        status: "indexed",
      })
    })
    await waitFor(() => {
      const data = qc.getQueryData<Document>(["documents", "d-1"])
      expect(data?.status).toBe("indexed")
    })
    unmount()
  })

  it("walks a document through the full happy path", async () => {
    const qc = new QueryClient()
    qc.setQueryData(["documents", "d-1"], makeDoc({ status: "pending" }))

    const { unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    for (const status of ["parsing", "chunking", "embedding", "indexed"]) {
      act(() => {
        dispatchEvent(FakeSocket.instances[0]!, {
          type: "ingestion.status",
          document_id: "d-1",
          status,
        })
      })
    }
    await waitFor(() => {
      const data = qc.getQueryData<Document>(["documents", "d-1"])
      expect(data?.status).toBe("indexed")
    })
    unmount()
  })

  it("ignores out-of-order events", async () => {
    const qc = new QueryClient()
    qc.setQueryData(["documents", "d-1"], makeDoc({ status: "pending" }))

    const { unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    // Late events must not move the document back.
    act(() => {
      dispatchEvent(FakeSocket.instances[0]!, {
        type: "ingestion.status",
        document_id: "d-1",
        status: "embedding",
      })
    })
    act(() => {
      dispatchEvent(FakeSocket.instances[0]!, {
        type: "ingestion.status",
        document_id: "d-1",
        status: "parsing",
      })
    })
    act(() => {
      dispatchEvent(FakeSocket.instances[0]!, {
        type: "ingestion.status",
        document_id: "d-1",
        status: "chunking",
      })
    })
    await waitFor(() => {
      const data = qc.getQueryData<Document>(["documents", "d-1"])
      expect(data?.status).toBe("embedding")
    })
    unmount()
  })

  it("updates multiple documents independently", async () => {
    const qc = new QueryClient()
    qc.setQueryData(["documents", "A"], makeDoc({ id: "A", status: "pending" }))
    qc.setQueryData(["documents", "B"], makeDoc({ id: "B", status: "pending" }))
    qc.setQueryData(["documents", "C"], makeDoc({ id: "C", status: "pending" }))

    const { unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    act(() => {
      dispatchEvent(FakeSocket.instances[0]!, {
        type: "ingestion.status",
        document_id: "A",
        status: "parsing",
      })
    })
    act(() => {
      dispatchEvent(FakeSocket.instances[0]!, {
        type: "ingestion.status",
        document_id: "B",
        status: "embedding",
      })
    })
    act(() => {
      dispatchEvent(FakeSocket.instances[0]!, {
        type: "ingestion.status",
        document_id: "C",
        status: "indexed",
      })
    })
    await waitFor(() => {
      expect(qc.getQueryData<Document>(["documents", "A"])?.status).toBe("parsing")
      expect(qc.getQueryData<Document>(["documents", "B"])?.status).toBe("embedding")
      expect(qc.getQueryData<Document>(["documents", "C"])?.status).toBe("indexed")
    })
    unmount()
  })

  it("ignores malformed events", async () => {
    const qc = new QueryClient()
    qc.setQueryData(["documents", "d-1"], makeDoc({ status: "pending" }))

    const { unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    // Malformed JSON, unknown event type, unknown status.
    act(() => {
      FakeSocket.instances[0]!.dispatch("message", { data: "not json" })
      FakeSocket.instances[0]!.dispatch("message", {
        data: JSON.stringify({ type: "wat" }),
      })
      FakeSocket.instances[0]!.dispatch("message", {
        data: JSON.stringify({
          type: "ingestion.status",
          document_id: "d-1",
          status: "nope",
        }),
      })
    })
    const data = qc.getQueryData<Document>(["documents", "d-1"])
    expect(data?.status).toBe("pending")
    unmount()
  })

  it("tears down the socket when the last consumer unmounts", async () => {
    const qc = new QueryClient()
    const first = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    const initialSocket = FakeSocket.instances[0]!
    const second = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    expect(FakeSocket.instances).toHaveLength(1)
    // The second mount still uses the socket.
    first.unmount()
    expect(FakeSocket.instances).toHaveLength(1)
    expect(initialSocket.closed).toBe(false)
    second.unmount()
    expect(initialSocket.closed).toBe(true)
  })

  it("does not connect when there is no access token", () => {
    useAuthStore.setState({ accessToken: null })
    const qc = new QueryClient()
    const { result, unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    expect(FakeSocket.instances).toHaveLength(0)
    expect(result.current.connectionState).toBe("closed")
    unmount()
  })

  // `waitFor` hangs with Vitest's fake timers, so these tests use the real clock.
  it("reports 'polling' when WS is closed and in-flight docs exist", async () => {
    const qc = new QueryClient()
    qc.setQueryData(["documents", { limit: 50, offset: 0 }], {
      items: [makeDoc({ id: "d-1", status: "pending" })],
      total: 1,
      limit: 50,
      offset: 0,
    })

    const { result, unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
      FakeSocket.instances[0]!.dispatch("close", { code: 1006 })
    })
    await waitFor(() => expect(result.current.connectionState).toBe("polling"))
    unmount()
  })

  it("invalidates the documents list on a 5s cadence while polling", async () => {
    const qc = new QueryClient()
    qc.setQueryData(["documents", { limit: 50, offset: 0 }], {
      items: [makeDoc({ id: "d-1", status: "pending" })],
      total: 1,
      limit: 50,
      offset: 0,
    })
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries")
    // Look for the 5-second timer instead of waiting for it.
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval")

    const { result, unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
      FakeSocket.instances[0]!.dispatch("close", { code: 1006 })
    })
    await waitFor(() => expect(result.current.connectionState).toBe("polling"))
    const intervalCall = setIntervalSpy.mock.calls.find((c) => c[1] === 5_000)
    expect(intervalCall).toBeDefined()
    // The first refetch does not wait for the timer.
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["documents"],
    })
    setIntervalSpy.mockRestore()
    unmount()
  })

  it("stops polling when all in-flight docs reach a terminal state", async () => {
    const qc = new QueryClient()
    qc.setQueryData(["documents", { limit: 50, offset: 0 }], {
      items: [makeDoc({ id: "d-1", status: "pending" })],
      total: 1,
      limit: 50,
      offset: 0,
    })

    const { result, unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
      FakeSocket.instances[0]!.dispatch("close", { code: 1006 })
    })
    await waitFor(() => expect(result.current.connectionState).toBe("polling"))

    act(() => {
      qc.setQueryData(["documents", { limit: 50, offset: 0 }], {
        items: [makeDoc({ id: "d-1", status: "indexed" })],
        total: 1,
        limit: 50,
        offset: 0,
      })
    })
    await waitFor(() => expect(result.current.connectionState).toBe("closed"))
    unmount()
  })

  it("does not poll when the WebSocket is open", async () => {
    const qc = new QueryClient()
    qc.setQueryData(["documents", { limit: 50, offset: 0 }], {
      items: [makeDoc({ id: "d-1", status: "pending" })],
      total: 1,
      limit: 50,
      offset: 0,
    })
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries")

    const { result, unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    await waitFor(() => expect(result.current.connectionState).toBe("open"))
    // The one load when the socket opens.
    invalidateSpy.mockClear()
    // Leave time for a wrong refetch.
    await new Promise((r) => setTimeout(r, 200))
    expect(invalidateSpy).not.toHaveBeenCalled()
    unmount()
  })

  it("does not poll without an access token", async () => {
    useAuthStore.setState({ accessToken: null })
    const qc = new QueryClient()
    qc.setQueryData(["documents", { limit: 50, offset: 0 }], {
      items: [makeDoc({ id: "d-1", status: "pending" })],
      total: 1,
      limit: 50,
      offset: 0,
    })
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries")

    const { result, unmount } = renderHook(() => useIngestionStatus(), {
      wrapper: makeWrapper(qc),
    })
    expect(result.current.connectionState).toBe("closed")
    await new Promise((r) => setTimeout(r, 200))
    expect(invalidateSpy).not.toHaveBeenCalled()
    unmount()
  })
})
