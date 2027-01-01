import { describe, expect, it } from "vitest"

import { actionLabel, resourceTypeLabel, shortResourceId } from "@/services/audit"

it("names actions and things in words, and shows unknown ones as they are", () => {
  expect(actionLabel("document_deleted")).toBe("Document deleted")
  expect(actionLabel("login_failure")).toBe("Sign-in failed")
  expect(actionLabel("future_action")).toBe("future_action")
  expect(resourceTypeLabel("tenant")).toBe("Workspace")
  expect(resourceTypeLabel("something_new")).toBe("something_new")
  expect(resourceTypeLabel(null)).toBe("—")
})

describe("shortResourceId", () => {
  it("returns em-dash for null", () => {
    expect(shortResourceId(null)).toBe("—")
  })
  it("returns the raw id when short enough", () => {
    expect(shortResourceId("abc")).toBe("abc")
    expect(shortResourceId("abcdefghijkl")).toBe("abcdefghijkl")
  })
  it("truncates long ids to 8 chars + ellipsis", () => {
    expect(shortResourceId("abcdefghijklmnop")).toBe("abcdefgh…")
  })
})
