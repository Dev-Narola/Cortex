import { describe, expect, it } from "vitest"

import { loginSchema } from "@/lib/auth/login.schema"

describe("login schema", () => {
  it("accepts an email and a password, and trims the email", () => {
    const result = loginSchema.safeParse({ email: "  owner@acme.com  ", password: "x" })
    expect(result.data).toEqual({ email: "owner@acme.com", password: "x" })
  })

  it("rejects an invalid email", () => {
    expect(loginSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false)
  })

  it("rejects an empty password", () => {
    expect(loginSchema.safeParse({ email: "owner@acme.com", password: "" }).success).toBe(false)
  })
})
