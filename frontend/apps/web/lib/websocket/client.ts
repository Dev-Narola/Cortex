/**
 * A WebSocket that connects again after a drop, and keeps messages until it is open.
 * The document status socket and the chat socket use it.
 */

export type WebSocketState =
  | "idle"
  | "connecting"
  | "open"
  | "closing"
  | "closed"
  /** Never set here: `useIngestionStatus` reports it while it polls instead. */
  | "polling"

export interface WebSocketClientOptions {
  /** The URL, or a function read at every connect so a new connection gets the newest token. */
  url: string | (() => string)
  maxReconnectDelayMs?: number
  initialReconnectDelayMs?: number
  reconnectBackoffFactor?: number
  /** 0.2 makes each delay up to 20% shorter or longer. */
  reconnectJitter?: number
  /** It gives up after this many closes since the last open. */
  maxReconnectAttempts?: number
  onStateChange?: (state: WebSocketState) => void
  onMessage?: (data: string) => void
  onError?: (event: Event) => void
}

const DEFAULTS = {
  maxReconnectDelayMs: 30_000,
  initialReconnectDelayMs: 500,
  reconnectBackoffFactor: 2,
  reconnectJitter: 0.2,
  maxReconnectAttempts: 3,
}

/** Exponential backoff with jitter. The first attempt is 0. */
export function nextReconnectDelay(
  attempt: number,
  opts: Required<
    Pick<
      WebSocketClientOptions,
      | "initialReconnectDelayMs"
      | "maxReconnectDelayMs"
      | "reconnectBackoffFactor"
      | "reconnectJitter"
    >
  >,
): number {
  const base = Math.min(
    opts.maxReconnectDelayMs,
    opts.initialReconnectDelayMs * opts.reconnectBackoffFactor ** attempt,
  )
  const jitterRange = base * opts.reconnectJitter
  const jitter = (Math.random() * 2 - 1) * jitterRange
  return Math.max(0, Math.floor(base + jitter))
}

export class WebSocketClient {
  private socket: WebSocket | null = null
  private state: WebSocketState = "idle"
  private attempt = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private queue: string[] = []
  private opts: WebSocketClientOptions & {
    maxReconnectDelayMs: number
    initialReconnectDelayMs: number
    reconnectBackoffFactor: number
    reconnectJitter: number
    maxReconnectAttempts: number
  }
  private closedByUser = false
  /** It gave up: `connect()` does nothing until `reset()` or `disconnect()`. */
  private permanentlyDisabled = false

  constructor(options: WebSocketClientOptions) {
    this.opts = {
      ...DEFAULTS,
      ...options,
    }
  }

  /** Does nothing when it is connected or connecting, or when it gave up. */
  connect(): void {
    if (typeof WebSocket === "undefined") {
      // On the server.
      return
    }
    if (this.permanentlyDisabled) return
    if (this.state === "open" || this.state === "connecting") {
      return
    }
    this.closedByUser = false
    this.openSocket()
  }

  /** Allows `connect()` again after it gave up. */
  reset(): void {
    this.permanentlyDisabled = false
    this.attempt = 0
  }

  /** Close, drop the unsent messages and do not reconnect until `connect()`. */
  disconnect(): void {
    this.closedByUser = true
    this.queue = []
    this.cancelReconnect()
    if (this.socket) {
      this.setState("closing")
      try {
        this.socket.close(1000, "client disconnect")
      } catch {
        // ignore — the socket may already be dead
      }
    } else {
      this.setState("closed")
    }
    this.permanentlyDisabled = false
    this.attempt = 0
  }

  /** True only if the message was sent now. Before the socket opens, up to 100 messages wait. */
  send(message: string): boolean {
    if (this.state === "open" && this.socket) {
      try {
        this.socket.send(message)
        return true
      } catch {
        return false
      }
    }
    if (this.queue.length < 100) {
      this.queue.push(message)
    }
    return false
  }

  getState(): WebSocketState {
    return this.state
  }

  private openSocket(): void {
    if (typeof WebSocket === "undefined") return
    if (this.permanentlyDisabled) return
    this.setState("connecting")
    try {
      this.socket = new WebSocket(
        typeof this.opts.url === "function" ? this.opts.url() : this.opts.url,
      )
    } catch (err) {
      // The URL is not valid. Handle it like a lost connection.
      this.opts.onError?.(err as unknown as Event)
      this.handleClose()
      return
    }
    this.socket.addEventListener("open", this.handleOpen)
    this.socket.addEventListener("message", this.handleMessage)
    this.socket.addEventListener("error", this.handleError)
    this.socket.addEventListener("close", this.handleCloseEvent)
  }

  private handleOpen = (): void => {
    this.attempt = 0
    this.setState("open")
    if (this.queue.length > 0 && this.socket) {
      for (const m of this.queue) {
        try {
          this.socket.send(m)
        } catch {
          // drop
        }
      }
      this.queue = []
    }
  }

  private handleMessage = (event: MessageEvent): void => {
    // The server only sends text.
    if (typeof event.data === "string") {
      this.opts.onMessage?.(event.data)
    }
  }

  private handleError = (event: Event): void => {
    this.opts.onError?.(event)
    // A `close` event always follows, and that one reconnects.
  }

  private handleCloseEvent = (event: CloseEvent): void => {
    if (this.closedByUser) {
      this.setState("closed")
      return
    }
    // 4400-4499: the server refused this client, so the same request would fail again.
    // 1011: it cannot serve any socket now (Redis is down); the page polls instead.
    if (event.code === 1011 || (event.code >= 4400 && event.code <= 4499)) this.park()
    this.handleClose()
  }

  private handleClose(): void {
    this.setState("closed")
    this.socket = null
    if (this.closedByUser) return
    // A successful open sets this back to 0.
    this.attempt += 1
    this.scheduleReconnect()
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return
    if (this.permanentlyDisabled) return
    if (this.attempt >= this.opts.maxReconnectAttempts) {
      this.park()
      return
    }
    // `attempt` is already 1 after the first close.
    const delay = nextReconnectDelay(this.attempt - 1, this.opts)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.openSocket()
    }, delay)
  }

  /** Stop reconnecting until `reset()`. Drop unsent messages: the user was told they failed. */
  private park(): void {
    this.permanentlyDisabled = true
    this.queue = []
  }

  private cancelReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.attempt = 0
  }

  private setState(next: WebSocketState): void {
    if (this.state === next) return
    this.state = next
    this.opts.onStateChange?.(next)
  }
}
