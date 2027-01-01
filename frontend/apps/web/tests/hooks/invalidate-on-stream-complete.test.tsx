/** useInvalidateOnStreamEnd: the saved answer is loaded when a turn ends. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useConversationStreamStore } from "@/hooks/chat/conversationStreamStore"
import { useInvalidateOnStreamEnd } from "@/hooks/chat/useSendMessage"
import type { Conversation } from "@/types/conversation"

function makeConversation(): Conversation {
  return {
    id: "c-1",
    tenantId: "t-1",
    userId: "u-1",
    title: "Cortex",
    summary: null,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
    messages: [],
  }
}

beforeEach(() => {
  useConversationStreamStore.getState().resetAll()
})

afterEach(() => {
  useConversationStreamStore.getState().resetAll()
})

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
}

describe("useInvalidateOnStreamEnd", () => {
  it("invalidates the conversation query when the stream completes", async () => {
    const qc = new QueryClient()
    qc.setQueryData<Conversation>(["conversations", "c-1"], makeConversation())
    useConversationStreamStore.getState().beginTurn("c-1", "hi")
    useConversationStreamStore.getState().applyEvent("c-1", {
      type: "message_start",
      messageId: "a-1",
    })
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries")

    renderHook(() => useInvalidateOnStreamEnd("c-1"), {
      wrapper: makeWrapper(qc),
    })

    act(() => {
      useConversationStreamStore.getState().applyEvent("c-1", {
        type: "message_complete",
        messageId: "a-1",
      })
    })
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: ["conversations", "c-1"],
      })
    })
  })

  it("does NOT invalidate while the stream is in flight", () => {
    const qc = new QueryClient()
    qc.setQueryData<Conversation>(["conversations", "c-1"], makeConversation())
    useConversationStreamStore.getState().beginTurn("c-1", "hi")
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries")
    renderHook(() => useInvalidateOnStreamEnd("c-1"), {
      wrapper: makeWrapper(qc),
    })
    expect(invalidateSpy).not.toHaveBeenCalled()
  })

  it.each(["error", "interrupted"] as const)("also invalidates after %s", async (end) => {
    const qc = new QueryClient()
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries")
    const store = useConversationStreamStore.getState()
    store.beginTurn("c-1", "hi")
    renderHook(() => useInvalidateOnStreamEnd("c-1"), { wrapper: makeWrapper(qc) })
    // Before message_start the server has not saved the question: a refetch would drop it.
    act(() => store.markInterrupted("c-1"))
    expect(invalidateSpy).not.toHaveBeenCalled()
    store.beginTurn("c-1", "hi")
    act(() => {
      store.applyEvent("c-1", { type: "message_start", messageId: "a-1" })
      if (end === "error") store.applyEvent("c-1", { type: "error", code: "GENERATION_FAILED" })
      else store.markInterrupted("c-1")
    })
    await waitFor(() =>
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["conversations", "c-1"] }),
    )
  })
})
