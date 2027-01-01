import { describe, expect, it } from "vitest"

import { resolvePostAuthDestination } from "@/lib/auth/post-auth-destination"

describe("resolvePostAuthDestination", () => {
  it("opens the dashboard without ?next=", () => {
    expect(resolvePostAuthDestination(null)).toBe("/app/dashboard")
  })

  it("keeps a path of this site, with its query", () => {
    expect(resolvePostAuthDestination("/app/settings")).toBe("/app/settings")
    expect(resolvePostAuthDestination("/app/search?q=leave")).toBe("/app/search?q=leave")
  })

  it.each([
    "https://evil.com",
    "http://evil.com/x",
    "//evil.com",
    "/\\evil.com",
    "/..//evil.com",
    "app/dashboard",
    "javascript:alert(1)",
  ])("ignores %s (open redirect)", (next) => {
    expect(resolvePostAuthDestination(next)).toBe("/app/dashboard")
  })
})
