/**
 * Turns a caught API error into a kind the UI can switch on and a message a user can read.
 * The server's own message wins, except for 5xx, where it says nothing useful.
 */

import { messageFromBody } from "@cortex/api-client"

export type FrontendErrorKind =
  | "validation" // 400, 422
  | "unauthorized" // 401
  | "forbidden" // 403
  | "not_found" // 404
  | "rate_limited" // 429
  | "server" // 5xx
  | "network" // no response
  | "unknown"

export class FrontendError extends Error {
  public readonly kind: FrontendErrorKind
  public readonly status: number | null

  constructor(input: { kind: FrontendErrorKind; message: string; status?: number | null }) {
    super(input.message)
    this.name = "FrontendError"
    this.kind = input.kind
    this.status = input.status ?? null
  }
}

const BY_STATUS: Record<number, [FrontendErrorKind, string]> = {
  400: ["validation", "Please check the form fields and try again."],
  401: ["unauthorized", "Your session has expired. Please sign in again."],
  403: ["forbidden", "You don't have permission to do that."],
  404: ["not_found", "That resource was not found."],
  422: ["validation", "Please check the form fields and try again."],
  429: ["rate_limited", "Too many requests. Please slow down."],
}

export function toFrontendError(err: unknown): FrontendError {
  if (err instanceof FrontendError) return err
  // `fetch` reports a lost connection as a TypeError; any other Error was thrown by our own code.
  if (err instanceof Error && !(err instanceof TypeError) && !("status" in err)) {
    return new FrontendError({ kind: "unknown", message: err.message })
  }
  if (!err || typeof err !== "object" || !("status" in err)) {
    return new FrontendError({
      kind: "network",
      message: "Network error. Check your connection and try again.",
    })
  }
  const { status, body } = err as { status: number; body: unknown }
  if (status >= 500) {
    return new FrontendError({
      kind: "server",
      status,
      message: "The server hit an error. Please try again in a moment.",
    })
  }
  const [kind, fallback] = BY_STATUS[status] ?? ["unknown", "Something went wrong."]
  return new FrontendError({ kind, status, message: messageFromBody(body) ?? fallback })
}
