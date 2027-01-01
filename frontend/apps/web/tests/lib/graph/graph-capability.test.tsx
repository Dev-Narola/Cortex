/** When the graph is drawn in 3D and when in 2D. */
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  GRAPH_2D_CONCURRENCY_THRESHOLD,
  GRAPH_2D_VIEWPORT_THRESHOLD_PX,
  resolveGraphCapability,
  useGraphCapability,
} from "@/lib/graph/graph-capability"

describe("resolveGraphCapability (pure decision function)", () => {
  it("returns '2d' when the viewport is below the threshold", () => {
    expect(
      resolveGraphCapability({
        viewportWidth: GRAPH_2D_VIEWPORT_THRESHOLD_PX - 1,
        hardwareConcurrency: 8,
        prefersReducedMotion: false,
      }),
    ).toBe("2d")
  })

  it("returns '3d' when the viewport is at or above the threshold", () => {
    expect(
      resolveGraphCapability({
        viewportWidth: GRAPH_2D_VIEWPORT_THRESHOLD_PX,
        hardwareConcurrency: 8,
        prefersReducedMotion: false,
      }),
    ).toBe("3d")
  })

  it("returns '2d' when the user prefers reduced motion", () => {
    expect(
      resolveGraphCapability({
        viewportWidth: 1440,
        hardwareConcurrency: 8,
        prefersReducedMotion: true,
      }),
    ).toBe("2d")
  })

  it("returns '2d' when the hardware concurrency is below the threshold", () => {
    expect(
      resolveGraphCapability({
        viewportWidth: 1440,
        hardwareConcurrency: GRAPH_2D_CONCURRENCY_THRESHOLD - 1,
        prefersReducedMotion: false,
      }),
    ).toBe("2d")
  })

  it("returns '3d' for a capable desktop-class device", () => {
    expect(
      resolveGraphCapability({
        viewportWidth: 1920,
        hardwareConcurrency: 8,
        prefersReducedMotion: false,
      }),
    ).toBe("3d")
  })

  it("treats a `null` hardwareConcurrency as 'unknown' rather than failing", () => {
    // Some browsers do not report it: the other signals decide then.
    expect(
      resolveGraphCapability({
        viewportWidth: 1920,
        hardwareConcurrency: null,
        prefersReducedMotion: false,
      }),
    ).toBe("3d")
  })

  it("prioritises the viewport signal over the others", () => {
    expect(
      resolveGraphCapability({
        viewportWidth: 375,
        hardwareConcurrency: 16,
        prefersReducedMotion: false,
      }),
    ).toBe("2d")
  })

  it("prioritises the reduced-motion signal over the hardware signal", () => {
    expect(
      resolveGraphCapability({
        viewportWidth: 1920,
        hardwareConcurrency: 16,
        prefersReducedMotion: true,
      }),
    ).toBe("2d")
  })
})

describe("useGraphCapability (hook)", () => {
  let originalMatchMedia: typeof window.matchMedia | undefined
  let originalInnerWidth: number
  let listeners: Array<(e: { matches: boolean }) => void> = []
  let currentMatches = false

  beforeEach(() => {
    listeners = []
    currentMatches = false
    originalMatchMedia = window.matchMedia
    originalInnerWidth = window.innerWidth
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        get matches() {
          return currentMatches
        },
        media: query,
        addEventListener: (_: string, cb: (e: { matches: boolean }) => void) => {
          listeners.push(cb)
        },
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1440,
    })
  })

  afterEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: originalMatchMedia,
    })
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    })
    vi.restoreAllMocks()
  })

  it("resolves to '3d' for a desktop-class viewport with full motion", () => {
    const { result } = renderHook(() => useGraphCapability())
    expect(result.current).toBe("3d")
  })

  it("re-renders when the viewport crosses the threshold", () => {
    const { result } = renderHook(() => useGraphCapability())
    expect(result.current).toBe("3d")
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 375,
    })
    act(() => {
      window.dispatchEvent(new Event("resize"))
    })
    expect(result.current).toBe("2d")
  })

  it("re-renders when reduced-motion flips", () => {
    const { result } = renderHook(() => useGraphCapability())
    expect(result.current).toBe("3d")
    currentMatches = true
    act(() => {
      for (const cb of listeners) cb({ matches: true })
    })
    expect(result.current).toBe("2d")
  })
})
