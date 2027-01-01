/** ConversationHistory: a failed delete or refresh is told, and the rows stay. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, expect, it, vi } from "vitest"

import { ApiError } from "@cortex/api-client"

const toast = vi.hoisted(() => vi.fn())
const api = { get: vi.fn(), delete: vi.fn() }

vi.mock("@cortex/ui", async (original) => ({ ...(await original<object>()), toast }))
vi.mock("@/lib/auth/api-client", async (original) => ({
  ...(await original<object>()),
  getApiClient: () => api,
}))
vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  useRouter: () => ({ push: vi.fn() }),
}))

import { ConversationHistory } from "@/components/chat/history/ConversationHistory"

let client: QueryClient

beforeEach(async () => {
  vi.clearAllMocks()
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const row = {
    id: "c-1",
    tenant_id: "t-1",
    user_id: "u-1",
    title: "Pump manual",
    summary: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  }
  api.get.mockResolvedValueOnce({ items: [row], total: 1, limit: 50, offset: 0 })
  render(
    <QueryClientProvider client={client}>
      <ConversationHistory />
    </QueryClientProvider>,
  )
  await screen.findByText("Pump manual")
})

const openDelete = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Open conversation actions" }))
  await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }))
}

it("says that a delete failed, and shows the row again", async () => {
  api.delete.mockRejectedValueOnce(new ApiError(500, null))
  await openDelete()
  await userEvent.click(screen.getByRole("button", { name: "Delete" }))
  await waitFor(() =>
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't delete the conversation" }),
    ),
  )
  expect(screen.getByText("Pump manual")).toBeInTheDocument()
})

it("gives the focus back to the menu button after Cancel", async () => {
  await openDelete()
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
  expect(screen.getByRole("button", { name: "Open conversation actions" })).toHaveFocus()
})

it("keeps the rows when a later refresh fails", async () => {
  api.get.mockRejectedValueOnce(new ApiError(500, null))
  await act(() => client.invalidateQueries())
  expect(api.get).toHaveBeenCalledTimes(2)
  expect(screen.getByText("Pump manual")).toBeInTheDocument()
  expect(screen.queryByRole("alert")).not.toBeInTheDocument()
})
