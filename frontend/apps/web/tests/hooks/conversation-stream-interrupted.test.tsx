/** markInterrupted: keeps the partial answer, and changes only a turn in flight. */

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { useConversationStreamStore } from "@/hooks/chat/conversationStreamStore"

const CONV = "c-1"

beforeEach(() => {
  useConversationStreamStore.getState().resetAll()
})

afterEach(() => {
  useConversationStreamStore.getState().resetAll()
})

describe("conversationStreamStore.markInterrupted", () => {
  it("flips a sending stream to interrupted and preserves content", () => {
    useConversationStreamStore.getState().beginTurn(CONV, "what is pgvector?")
    useConversationStreamStore.getState().applyEvent(CONV, {
      type: "message_start",
      messageId: "a-1",
    })
    useConversationStreamStore.getState().applyEvent(CONV, {
      type: "token",
      content: "Cortex uses ",
    })
    useConversationStreamStore.getState().applyEvent(CONV, {
      type: "token",
      content: "pgvector.",
    })
    expect(useConversationStreamStore.getState().streams.get(CONV)?.status).toBe("streaming")
    useConversationStreamStore.getState().markInterrupted(CONV, "lost connection")
    const row = useConversationStreamStore.getState().streams.get(CONV)
    expect(row?.status).toBe("interrupted")
    expect(row?.content).toBe("Cortex uses pgvector.")
    expect(row?.error?.code).toBe("INTERRUPTED")
    expect(row?.error?.message).toBe("lost connection")
  })

  it("is a no-op on a completed stream", () => {
    useConversationStreamStore.getState().beginTurn(CONV, "q")
    useConversationStreamStore.getState().applyEvent(CONV, {
      type: "message_start",
      messageId: "a-1",
    })
    useConversationStreamStore
      .getState()
      .applyEvent(CONV, { type: "message_complete", messageId: "a-1" })
    expect(useConversationStreamStore.getState().streams.get(CONV)?.status).toBe("completed")
    useConversationStreamStore.getState().markInterrupted(CONV)
    expect(useConversationStreamStore.getState().streams.get(CONV)?.status).toBe("completed")
  })

  it("is a no-op on an idle row", () => {
    useConversationStreamStore.getState().markInterrupted(CONV)
    expect(useConversationStreamStore.getState().streams.get(CONV)).toBeUndefined()
  })

  it("is a no-op on a missing conversation id", () => {
    useConversationStreamStore.getState().markInterrupted("nonexistent")
    expect(useConversationStreamStore.getState().streams.size).toBe(0)
  })
})
