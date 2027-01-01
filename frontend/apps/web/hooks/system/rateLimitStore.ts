/** What the rate limit banner shows. A store, because the API client sets it outside React. */

"use client"

import { create } from "zustand"

interface RateLimit {
  message: string | null
  /** When the banner closes by itself, in epoch ms. Null: only when the user closes it. */
  until: number | null
}

export const useRateLimitStore = create<RateLimit>(() => ({ message: null, until: null }))

export function showRateLimit(message: string | null, retryAfterMs: number | null): void {
  useRateLimitStore.setState({
    message: message ?? "Too many requests. Please slow down.",
    until: retryAfterMs ? Date.now() + retryAfterMs : null,
  })
}

export const dismissRateLimit = () => useRateLimitStore.setState({ message: null, until: null })
