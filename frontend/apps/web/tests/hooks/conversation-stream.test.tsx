/** useConversationStream: one shared socket per conversation, and its events in the store. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { StrictMode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useConversationStreamStore } from "@/hooks/chat/conversationStreamStore"
import {
  _resetConversationSockets,
  useConversationStream,
} from "@/hooks/chat/useConversationStream"
import { useAuthStore } from "@/lib/auth/store"

class FakeSocket {
  static instances: FakeSocket[] = []
  static reset() {
    FakeSocket.instances = []
  }
  url: string
  closed = false
  sent: string[] = []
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
  send(data: string): void {
    this.sent.push(data)
  }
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
  _resetConversationSockets()
  useConversationStreamStore.getState().resetAll()
  vi.stubGlobal(
    "WebSocket",
    vi.fn((url: string) => new FakeSocket(url)) as unknown as typeof WebSocket,
  )
  useAuthStore.setState({
    accessToken: "tok-1",
    expiresAt: Date.now() + 3_600_000,
    hydrated: true,
    restored: true,
    isRestoring: false,
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  _resetConversationSockets()
  useConversationStreamStore.getState().resetAll()
  useAuthStore.getState().clear()
})

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
}

describe("useConversationStream", () => {
  it("opens one socket with the correct URL when a turn starts", async () => {
    const qc = new QueryClient()
    const { result, unmount } = renderHook(() => useConversationStream("c-1"), {
      wrapper: makeWrapper(qc),
    })
    // The socket opens only when a turn starts.
    expect(result.current.stream.status).toBe("idle")
    act(() => {
      useConversationStreamStore.getState().beginTurn("c-1", "What is Cortex?")
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    const url = FakeSocket.instances[0]!.url
    expect(url).toContain("/ws/conversations/c-1")
    expect(url).toContain("token=tok-1")
    unmount()
  })

  it("refcounts: two mounts share one socket", async () => {
    const qc = new QueryClient()
    const a = renderHook(() => useConversationStream("c-1"), {
      wrapper: makeWrapper(qc),
    })
    const b = renderHook(() => useConversationStream("c-1"), {
      wrapper: makeWrapper(qc),
    })
    act(() => {
      useConversationStreamStore.getState().beginTurn("c-1", "hi")
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    expect(FakeSocket.instances).toHaveLength(1)
    a.unmount()
    b.unmount()
  })

  it("disconnects on the last unmount", async () => {
    const qc = new QueryClient()
    const a = renderHook(() => useConversationStream("c-1"), {
      wrapper: makeWrapper(qc),
    })
    const b = renderHook(() => useConversationStream("c-1"), {
      wrapper: makeWrapper(qc),
    })
    act(() => {
      useConversationStreamStore.getState().beginTurn("c-1", "hi")
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    a.unmount()
    expect(FakeSocket.instances[0]!.closed).toBe(false)
    b.unmount()
    await waitFor(() => expect(FakeSocket.instances[0]!.closed).toBe(true))
  })

  it("sends a question from before the mount once, also when React mounts twice", async () => {
    useConversationStreamStore.getState().beginTurn("c-1", "What is Cortex?")
    const qc = new QueryClient()
    const { result } = renderHook(() => useConversationStream("c-1"), {
      wrapper: ({ children }) => <StrictMode>{makeWrapper(qc)({ children })}</StrictMode>,
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => FakeSocket.instances[0]!.dispatch("open", {}))
    await new Promise((r) => setTimeout(r, 20))
    expect(FakeSocket.instances).toHaveLength(1)
    expect(FakeSocket.instances[0]!.sent).toHaveLength(1)
    expect(result.current.stream.status).toBe("sending")
  })

  it("drives the socket when the store flips to sending", async () => {
    const qc = new QueryClient()
    const { unmount } = renderHook(() => useConversationStream("c-1"), {
      wrapper: makeWrapper(qc),
    })
    act(() => {
      useConversationStreamStore.getState().beginTurn("c-1", "What is Cortex?")
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    await waitFor(() => {
      const sent = FakeSocket.instances[0]!.sent
      expect(sent).toHaveLength(1)
      expect(JSON.parse(sent[0]!)).toEqual({
        type: "message",
        content: "What is Cortex?",
      })
    })
    unmount()
  })

  it("routes token events into the store accumulator", async () => {
    const qc = new QueryClient()
    const { unmount } = renderHook(() => useConversationStream("c-1"), {
      wrapper: makeWrapper(qc),
    })
    act(() => {
      useConversationStreamStore.getState().beginTurn("c-1", "hi")
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    act(() => {
      FakeSocket.instances[0]!.dispatch("message", {
        data: JSON.stringify({ type: "message_start", message_id: "a-1" }),
      })
      FakeSocket.instances[0]!.dispatch("message", {
        data: JSON.stringify({ type: "token", content: "Cortex" }),
      })
      FakeSocket.instances[0]!.dispatch("message", {
        data: JSON.stringify({ type: "token", content: " uses " }),
      })
      FakeSocket.instances[0]!.dispatch("message", {
        data: JSON.stringify({ type: "token", content: "Postgres" }),
      })
    })
    await waitFor(() => {
      const stream = useConversationStreamStore.getState().streams.get("c-1")
      expect(stream?.content).toBe("Cortex uses Postgres")
      expect(stream?.assistantMessageId).toBe("a-1")
      expect(stream?.status).toBe("streaming")
    })
    act(() => {
      FakeSocket.instances[0]!.dispatch("message", {
        data: JSON.stringify({ type: "message_complete", message_id: "a-1" }),
      })
    })
    await waitFor(() => {
      const stream = useConversationStreamStore.getState().streams.get("c-1")
      expect(stream?.status).toBe("completed")
    })
    unmount()
  })

  it("routes error events into the store", async () => {
    const qc = new QueryClient()
    const { unmount } = renderHook(() => useConversationStream("c-1"), {
      wrapper: makeWrapper(qc),
    })
    act(() => {
      useConversationStreamStore.getState().beginTurn("c-1", "hi")
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    act(() => {
      FakeSocket.instances[0]!.dispatch("message", {
        data: JSON.stringify({
          type: "error",
          code: "GENERATION_FAILED",
          message: "LLM down",
        }),
      })
    })
    await waitFor(() => {
      const stream = useConversationStreamStore.getState().streams.get("c-1")
      expect(stream?.status).toBe("error")
      expect(stream?.error?.code).toBe("GENERATION_FAILED")
    })
    unmount()
  })

  it("shows an interrupted answer when the socket drops mid-answer, and does not reconnect", async () => {
    renderHook(() => useConversationStream("c-1"), { wrapper: makeWrapper(new QueryClient()) })
    act(() => {
      useConversationStreamStore.getState().beginTurn("c-1", "hi")
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      const sock = FakeSocket.instances[0]!
      sock.dispatch("open", {})
      sock.dispatch("message", { data: JSON.stringify({ type: "message_start", message_id: "a" }) })
      sock.dispatch("message", { data: JSON.stringify({ type: "token", content: "Half" }) })
      sock.dispatch("close", { code: 1006 })
    })
    const stream = useConversationStreamStore.getState().streams.get("c-1")
    expect(stream).toMatchObject({ status: "interrupted", content: "Half" })
    expect(FakeSocket.instances).toHaveLength(1)
  })

  it("keeps the server's error when the socket closes after it", async () => {
    renderHook(() => useConversationStream("c-1"), { wrapper: makeWrapper(new QueryClient()) })
    act(() => {
      useConversationStreamStore.getState().beginTurn("c-1", "hi")
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      const sock = FakeSocket.instances[0]!
      sock.dispatch("open", {})
      sock.dispatch("message", { data: JSON.stringify({ type: "error", code: "UNAUTHORIZED" }) })
      sock.dispatch("close", { code: 4401 })
    })
    const stream = useConversationStreamStore.getState().streams.get("c-1")
    expect(stream).toMatchObject({ status: "error", error: { code: "UNAUTHORIZED" } })
  })

  it("ignores a second beginTurn while a turn is in flight", async () => {
    const qc = new QueryClient()
    const { unmount } = renderHook(() => useConversationStream("c-1"), {
      wrapper: makeWrapper(qc),
    })
    act(() => {
      useConversationStreamStore.getState().beginTurn("c-1", "first")
    })
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1))
    act(() => {
      FakeSocket.instances[0]!.dispatch("open", {})
    })
    await waitFor(() => expect(FakeSocket.instances[0]!.sent).toHaveLength(1))
    act(() => {
      useConversationStreamStore.getState().beginTurn("c-1", "second (should be dropped)")
    })
    expect(FakeSocket.instances[0]!.sent).toHaveLength(1)
    unmount()
  })
})
