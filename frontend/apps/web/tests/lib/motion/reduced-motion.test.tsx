import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { usePrefersReducedMotion } from "@/lib/motion/reduced-motion"

describe("usePrefersReducedMotion", () => {
  type Listener = (e: { matches: boolean }) => void
  let listeners: Listener[] = []
  let currentMatches = false

  const installMatchMedia = (initial: boolean) => {
    currentMatches = initial
    listeners = []
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        get matches() {
          return currentMatches
        },
        media: query,
        addEventListener: (_: string, cb: Listener) => {
          listeners.push(cb)
        },
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })
  }

  const setMatches = (next: boolean) => {
    currentMatches = next
    for (const cb of listeners) {
      cb({ matches: next })
    }
  }

  beforeEach(() => {
    installMatchMedia(false)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("returns false when the user has not set a preference", () => {
    installMatchMedia(false)
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(false)
  })

  it("returns true when matchMedia reports 'reduce'", () => {
    installMatchMedia(true)
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(true)
  })

  it("re-renders when the media-query changes (live subscription)", () => {
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(false)
    act(() => {
      setMatches(true)
    })
    expect(result.current).toBe(true)
    act(() => {
      setMatches(false)
    })
    expect(result.current).toBe(false)
  })

  it("returns the server snapshot (`false`) when matchMedia is not implemented", () => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: undefined,
    })
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(false)
  })
})
