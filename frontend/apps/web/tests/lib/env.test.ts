/** The default of a public setting that is missing. */

import { afterEach, describe, expect, it, vi } from "vitest"

describe("publicEnv", () => {
  const originalApiUrl = process.env.NEXT_PUBLIC_API_URL

  afterEach(() => {
    if (originalApiUrl === undefined) {
      // biome-ignore lint/performance/noDelete: must remove the key so Zod's .default() kicks in
      delete process.env.NEXT_PUBLIC_API_URL
    } else {
      process.env.NEXT_PUBLIC_API_URL = originalApiUrl
    }
  })

  it("falls back to localhost when env is missing", async () => {
    // biome-ignore lint/performance/noDelete: must remove the key so Zod's .default() kicks in
    delete process.env.NEXT_PUBLIC_API_URL
    // The settings are read at import, so import the module again.
    vi.resetModules()
    const mod = await import("@cortex/config")
    expect(mod.publicEnv.NEXT_PUBLIC_API_URL).toBe("http://localhost:8000")
  })
})
