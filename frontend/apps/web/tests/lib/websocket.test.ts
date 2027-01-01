/** WebSocketClient with a fake `WebSocket`: the tests send the browser's events themselves. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { WebSocketClient, type WebSocketState, nextReconnectDelay } from "@/lib/websocket/client"

class FakeWebSocket {
  static instances: FakeWebSocket[] = []
  static reset() {
    FakeWebSocket.instances = []
  }
  url: string
  readyState = 0 // CONNECTING
  sent: string[] = []
  closed = false
  private listeners = new Map<string, Array<(e: unknown) => void>>()

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  addEventListener(name: string, cb: (e: unknown) => void): void {
    if (!this.listeners.has(name)) this.listeners.set(name, [])
    this.listeners.get(name)!.push(cb)
  }
  removeEventListener(name: string, cb: (e: unknown) => void): void {
    const arr = this.listeners.get(name)
    if (!arr) return
    const idx = arr.indexOf(cb)
    if (idx >= 0) arr.splice(idx, 1)
  }
  send(data: string): void {
    if (this.closed) throw new Error("socket closed")
    this.sent.push(data)
  }
  close(code?: number, _reason?: string): void {
    this.closed = true
    this.readyState = 3 // CLOSED
    this.dispatch("close", { code: code ?? 1000, reason: "" })
  }
  dispatch(name: string, payload: unknown): void {
    for (const cb of this.listeners.get(name) ?? []) cb(payload)
  }
}

beforeEach(() => {
  FakeWebSocket.reset()
  vi.stubGlobal(
    "WebSocket",
    vi.fn((url: string) => {
      return new FakeWebSocket(url)
    }) as unknown as typeof WebSocket,
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("WebSocketClient", () => {
  it("opens a connection on connect() and reports state transitions", () => {
    const states: WebSocketState[] = []
    const client = new WebSocketClient({
      url: "ws://test/ws/ingestion?token=x",
      onStateChange: (s) => states.push(s),
    })

    client.connect()

    const sock = FakeWebSocket.instances[0]!
    expect(client.getState()).toBe("connecting")
    expect(states).toEqual(["connecting"])

    sock.dispatch("open", {})
    expect(client.getState()).toBe("open")
    expect(states).toEqual(["connecting", "open"])
  })

  it("passes the URL to the WebSocket constructor", () => {
    const client = new WebSocketClient({
      url: "ws://test/ws/x?token=abc",
    })
    client.connect()
    const sock = FakeWebSocket.instances[0]!
    expect(sock.url).toBe("ws://test/ws/x?token=abc")
  })

  it("dispatches text messages to onMessage", () => {
    const onMessage = vi.fn()
    const client = new WebSocketClient({
      url: "ws://test",
      onMessage,
    })
    client.connect()
    const sock = FakeWebSocket.instances[0]!
    sock.dispatch("open", {})
    sock.dispatch("message", { data: "hello" })
    sock.dispatch("message", { data: "world" })
    expect(onMessage).toHaveBeenCalledTimes(2)
    expect(onMessage).toHaveBeenNthCalledWith(1, "hello")
    expect(onMessage).toHaveBeenNthCalledWith(2, "world")
    client.disconnect()
  })

  it("queues messages sent while connecting and drains on open", () => {
    const client = new WebSocketClient({ url: "ws://test" })
    client.connect()
    client.send("queued-1")
    client.send("queued-2")
    const sock = FakeWebSocket.instances[0]!
    expect(sock.sent).toEqual([])
    sock.dispatch("open", {})
    expect(sock.sent).toEqual(["queued-1", "queued-2"])
    client.send("live")
    expect(sock.sent).toEqual(["queued-1", "queued-2", "live"])
    client.disconnect()
  })

  it("returns false from send() when the socket is dead (does not throw)", () => {
    const client = new WebSocketClient({ url: "ws://test" })
    expect(client.send("x")).toBe(false)
  })

  it("schedules a reconnect on an unexpected close", () => {
    vi.useFakeTimers()
    const states: WebSocketState[] = []
    const client = new WebSocketClient({
      url: "ws://test",
      initialReconnectDelayMs: 100,
      onStateChange: (s) => states.push(s),
    })
    client.connect()
    const sock = FakeWebSocket.instances[0]!
    sock.dispatch("open", {})
    expect(client.getState()).toBe("open")
    sock.dispatch("close", { code: 1006, reason: "" })
    expect(client.getState()).toBe("closed")
    // The reconnect is planned but has not run yet.
    expect(FakeWebSocket.instances).toHaveLength(1)
    vi.advanceTimersByTime(200)
    expect(FakeWebSocket.instances).toHaveLength(2)
  })

  it.each([4400, 4401, 4403, 4429, 4499])("does not reconnect after close code %i", (code) => {
    vi.useFakeTimers()
    const client = new WebSocketClient({ url: "ws://test", initialReconnectDelayMs: 100 })
    client.connect()
    const sock = FakeWebSocket.instances[0]!
    sock.dispatch("open", {})
    sock.dispatch("close", { code, reason: "" })
    vi.advanceTimersByTime(60_000)
    expect(client.getState()).toBe("closed")
    expect(FakeWebSocket.instances).toHaveLength(1)
  })

  it("disconnect() cancels the reconnect loop", () => {
    vi.useFakeTimers()
    const client = new WebSocketClient({
      url: "ws://test",
      initialReconnectDelayMs: 100,
    })
    client.connect()
    const sock = FakeWebSocket.instances[0]!
    sock.dispatch("open", {})
    sock.dispatch("close", { code: 1006, reason: "" })
    expect(FakeWebSocket.instances).toHaveLength(1)
    client.disconnect()
    vi.advanceTimersByTime(1000)
    expect(FakeWebSocket.instances).toHaveLength(1)
  })

  it("connect() is idempotent while connecting/open", () => {
    const client = new WebSocketClient({ url: "ws://test" })
    client.connect()
    client.connect()
    expect(FakeWebSocket.instances).toHaveLength(1)
  })

  it("caps reconnect attempts at maxReconnectAttempts (default 3)", () => {
    vi.useFakeTimers()
    const client = new WebSocketClient({
      url: "ws://test/ws/ingestion",
      initialReconnectDelayMs: 10,
      reconnectBackoffFactor: 1,
      reconnectJitter: 0,
    })
    client.connect()
    // The third close reaches the limit.
    for (let i = 0; i < 3; i++) {
      const sock = FakeWebSocket.instances[i]!
      sock.dispatch("close", { code: 1006, reason: "" })
      vi.advanceTimersByTime(20)
    }
    expect(FakeWebSocket.instances).toHaveLength(3)
    vi.advanceTimersByTime(10_000)
    expect(FakeWebSocket.instances).toHaveLength(3)
  })

  it("reset() re-arms the connection after the cap is hit", () => {
    vi.useFakeTimers()
    const client = new WebSocketClient({
      url: "ws://test/ws/ingestion",
      initialReconnectDelayMs: 10,
      reconnectBackoffFactor: 1,
      reconnectJitter: 0,
    })
    client.connect()
    for (let i = 0; i < 3; i++) {
      const sock = FakeWebSocket.instances[i]!
      sock.dispatch("close", { code: 1006, reason: "" })
      vi.advanceTimersByTime(20)
    }
    expect(FakeWebSocket.instances).toHaveLength(3)
    client.reset()
    client.connect()
    expect(FakeWebSocket.instances).toHaveLength(4)
  })

  it("disconnect() clears the cap for the next connect()", () => {
    vi.useFakeTimers()
    const client = new WebSocketClient({
      url: "ws://test",
      initialReconnectDelayMs: 10,
      reconnectBackoffFactor: 1,
      reconnectJitter: 0,
    })
    client.connect()
    for (let i = 0; i < 3; i++) {
      const sock = FakeWebSocket.instances[i]!
      sock.dispatch("close", { code: 1006, reason: "" })
      vi.advanceTimersByTime(20)
    }
    expect(FakeWebSocket.instances).toHaveLength(3)
    client.disconnect()
    client.connect()
    expect(FakeWebSocket.instances).toHaveLength(4)
  })

  it("custom maxReconnectAttempts overrides the default", () => {
    vi.useFakeTimers()
    const client = new WebSocketClient({
      url: "ws://test",
      initialReconnectDelayMs: 10,
      reconnectBackoffFactor: 1,
      reconnectJitter: 0,
      maxReconnectAttempts: 1,
    })
    client.connect()
    const sock = FakeWebSocket.instances[0]!
    sock.dispatch("close", { code: 1006, reason: "" })
    vi.advanceTimersByTime(20)
    expect(FakeWebSocket.instances).toHaveLength(1)
  })

  it("a successful open resets the attempt counter", () => {
    vi.useFakeTimers()
    const client = new WebSocketClient({
      url: "ws://test",
      initialReconnectDelayMs: 10,
      reconnectBackoffFactor: 1,
      reconnectJitter: 0,
    })
    client.connect()
    FakeWebSocket.instances[0]!.dispatch("close", { code: 1006, reason: "" })
    vi.advanceTimersByTime(20)
    FakeWebSocket.instances[1]!.dispatch("open", {})
    expect(client.getState()).toBe("open")
    FakeWebSocket.instances[1]!.dispatch("close", { code: 1006, reason: "" })
    vi.advanceTimersByTime(20)
    // The open set the counter back to 0, so it tries again.
    expect(FakeWebSocket.instances.length).toBeGreaterThanOrEqual(3)
  })
})

describe("nextReconnectDelay", () => {
  it("grows exponentially up to the max", () => {
    const opts = {
      initialReconnectDelayMs: 500,
      maxReconnectDelayMs: 30_000,
      reconnectBackoffFactor: 2,
      reconnectJitter: 0,
    }
    expect(nextReconnectDelay(0, opts)).toBe(500)
    expect(nextReconnectDelay(1, opts)).toBe(1000)
    expect(nextReconnectDelay(2, opts)).toBe(2000)
    expect(nextReconnectDelay(3, opts)).toBe(4000)
  })

  it("caps at the max delay", () => {
    const opts = {
      initialReconnectDelayMs: 1000,
      maxReconnectDelayMs: 5000,
      reconnectBackoffFactor: 2,
      reconnectJitter: 0,
    }
    expect(nextReconnectDelay(10, opts)).toBe(5000)
  })

  it("applies jitter within the configured range", () => {
    const opts = {
      initialReconnectDelayMs: 1000,
      maxReconnectDelayMs: 30_000,
      reconnectBackoffFactor: 2,
      reconnectJitter: 0.5,
    }
    // 50% of 1000 ms, both ways.
    for (let i = 0; i < 20; i++) {
      const v = nextReconnectDelay(0, opts)
      expect(v).toBeGreaterThanOrEqual(500)
      expect(v).toBeLessThanOrEqual(1500)
    }
  })
})
