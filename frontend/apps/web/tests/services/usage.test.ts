import { expect, it, vi } from "vitest"

import { getUsageEvents, usageTypeLabel } from "@/services/usage"

const get = vi.fn()

vi.mock("@/lib/auth/api-client", () => ({ getApiClient: () => ({ get }) }))

it("asks the admin route for the newest events and unwraps the page", async () => {
  get.mockResolvedValueOnce({ items: [{ id: "e-1" }], next_cursor: null })
  expect(await getUsageEvents()).toEqual([{ id: "e-1" }])
  expect(get).toHaveBeenCalledWith("/api/v1/usage/events", { query: { limit: 50 } })
})

it("names usage in words, and shows an unknown type as it is", () => {
  expect(usageTypeLabel("completion")).toBe("Answers and agents")
  expect(usageTypeLabel("future_event_type")).toBe("future_event_type")
})
