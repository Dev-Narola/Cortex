import { expect, it, vi } from "vitest"

import { ApiError } from "@cortex/api-client"

import { createQueryClient } from "@/lib/query/client"

async function triesFor(error: Error): Promise<number> {
  const queryFn = vi.fn().mockRejectedValue(error)
  await createQueryClient()
    .fetchQuery({
      queryKey: ["x"],
      queryFn,
      retry: createQueryClient().getDefaultOptions().queries?.retry,
      retryDelay: 0,
    })
    .catch(() => undefined)
  return queryFn.mock.calls.length
}

it("asks again when the server or the network failed, but not after a 4xx answer", async () => {
  expect(await triesFor(new ApiError(503, null))).toBe(3)
  expect(await triesFor(new TypeError("Failed to fetch"))).toBe(3)
  expect(await triesFor(new ApiError(404, null))).toBe(1)
  expect(await triesFor(new ApiError(429, null))).toBe(1)
})
