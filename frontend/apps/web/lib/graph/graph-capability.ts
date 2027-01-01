/** Decides between the 3D graph (WebGL) and the simplified 2D one. */

import { useEffect, useState } from "react"

import { usePrefersReducedMotion } from "@/lib/motion/reduced-motion"

/** "unknown" until the first effect runs, because the server knows no window size. */
export type GraphCapability = "3d" | "2d" | "unknown"

/** Below this width (the `md` breakpoint) turning a 3D scene with a finger is no help. */
export const GRAPH_2D_VIEWPORT_THRESHOLD_PX = 768

/** Devices with fewer hardware threads are too slow for WebGL. */
export const GRAPH_2D_CONCURRENCY_THRESHOLD = 2

function readHardwareConcurrency(): number | null {
  const c = navigator.hardwareConcurrency
  return typeof c === "number" && Number.isFinite(c) ? c : null
}

/** Some browsers do not report the concurrency: then the other two decide. */
export function resolveGraphCapability(args: {
  viewportWidth: number
  hardwareConcurrency: number | null
  prefersReducedMotion: boolean
}): GraphCapability {
  if (args.viewportWidth < GRAPH_2D_VIEWPORT_THRESHOLD_PX) {
    return "2d"
  }
  if (args.prefersReducedMotion) return "2d"
  if (
    args.hardwareConcurrency !== null &&
    args.hardwareConcurrency < GRAPH_2D_CONCURRENCY_THRESHOLD
  ) {
    return "2d"
  }
  return "3d"
}

export function useGraphCapability(): GraphCapability {
  const reducedMotion = usePrefersReducedMotion()
  const [viewportWidth, setViewportWidth] = useState<number | null>(null)
  const [hardwareConcurrency, setHardwareConcurrency] = useState<number | null>(null)

  useEffect(() => {
    setViewportWidth(window.innerWidth)
    setHardwareConcurrency(readHardwareConcurrency())

    const onResize = () => setViewportWidth(window.innerWidth)
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])

  if (viewportWidth === null) return "unknown"
  return resolveGraphCapability({
    viewportWidth,
    hardwareConcurrency,
    prefersReducedMotion: reducedMotion,
  })
}
