// @vitest-environment node
import { NextRequest } from "next/server"
import { expect, it } from "vitest"

import { middleware } from "@/middleware"

function redirectOf(path: string, signedIn: boolean): string | null {
  const headers = signedIn ? { cookie: "cortex_auth_hint=1" } : undefined
  return middleware(new NextRequest(`https://cortex.test${path}`, { headers })).headers.get(
    "location",
  )
}

it("sends a signed-out person to the login page, and back afterwards", () => {
  expect(redirectOf("/app/search?q=a%20b", false)).toBe(
    "https://cortex.test/login?next=%2Fapp%2Fsearch%3Fq%3Da%2520b",
  )
  expect(redirectOf("/chat/c-1", false)).toBe("https://cortex.test/login?next=%2Fchat%2Fc-1")
  expect(redirectOf("/login", false)).toBeNull()
})

it("sends a signed-in person away from the login page only", () => {
  expect(redirectOf("/login", true)).toBe("https://cortex.test/app")
  expect(redirectOf("/app/documents", true)).toBeNull()
})
