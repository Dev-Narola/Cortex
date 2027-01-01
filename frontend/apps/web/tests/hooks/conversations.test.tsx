/** Renaming and deleting a conversation: shown at once, taken back when the server refuses. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { beforeEach, expect, it, vi } from "vitest"

import { ApiError } from "@cortex/api-client"

import { useDeleteConversation, useRenameConversation } from "@/hooks/chat"
import type { ConversationListResponse } from "@/types/conversation"

const api = { patch: vi.fn(), delete: vi.fn() }

vi.mock("@/lib/auth/api-client", async (original) => ({
  ...(await original<object>()),
  getApiClient: () => api,
}))

let client: QueryClient
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
)
const LIST = ["conversations", "list", 50]
const titles = () => client.getQueryData<ConversationListResponse>(LIST)?.items.map((c) => c.title)

beforeEach(() => {
  client = new QueryClient()
  client.setQueryData(LIST, {
    items: [
      { id: "c-1", title: "First" },
      { id: "c-2", title: "Second" },
    ],
    total: 2,
    limit: 50,
    offset: 0,
  })
  client.setQueryData(["conversations", "c-1"], { id: "c-1", title: "First", messages: [] })
})

it("renames the row at once, then the open conversation", async () => {
  const answer = Promise.withResolvers()
  api.patch.mockReturnValueOnce(answer.promise)
  const { result } = renderHook(() => useRenameConversation(), { wrapper })
  act(() => result.current.mutate({ id: "c-1", title: "New" }))
  await waitFor(() => expect(titles()).toEqual(["New", "Second"]))

  answer.resolve({ id: "c-1", title: "New" })
  await waitFor(() =>
    expect(client.getQueryData(["conversations", "c-1"])).toMatchObject({
      title: "New",
      messages: [],
    }),
  )
  expect(api.patch).toHaveBeenCalledWith("/api/v1/conversations/c-1", { title: "New" })
})

it("puts the old title and the deleted row back when the server refuses", async () => {
  api.patch.mockRejectedValueOnce(new ApiError(500, null))
  const rename = renderHook(() => useRenameConversation(), { wrapper })
  act(() => rename.result.current.mutate({ id: "c-1", title: "New" }))
  await waitFor(() => expect(rename.result.current.isError).toBe(true))
  expect(titles()).toEqual(["First", "Second"])

  api.delete.mockRejectedValueOnce(new ApiError(500, null))
  const remove = renderHook(() => useDeleteConversation(), { wrapper })
  act(() => remove.result.current.mutate("c-1"))
  await waitFor(() => expect(remove.result.current.isError).toBe(true))
  expect(titles()).toEqual(["First", "Second"])
})

it("takes a deleted conversation out of the list and the cache", async () => {
  api.delete.mockResolvedValueOnce(undefined)
  const { result } = renderHook(() => useDeleteConversation(), { wrapper })
  act(() => result.current.mutate("c-1"))
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(titles()).toEqual(["Second"])
  expect(client.getQueryData(["conversations", "c-1"])).toBeUndefined()
})
