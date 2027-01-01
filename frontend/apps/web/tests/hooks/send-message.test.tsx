/** useSendMessage: one turn at a time, and none without a session. */

import { renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it } from "vitest"

import { useSendMessage } from "@/hooks/chat"
import { useConversationStreamStore } from "@/hooks/chat/conversationStreamStore"
import { useAuthStore } from "@/lib/auth/store"

const store = () => useConversationStreamStore.getState()
const turn = () => store().streams.get("c-1")
const send = (content: string) => renderHook(() => useSendMessage("c-1")).result.current(content)

beforeEach(() => {
  store().resetAll()
  useAuthStore.setState({ accessToken: "token" })
})

afterEach(() => useAuthStore.getState().clear())

it("starts a turn, whose question is taken once", () => {
  expect(send("What is Cortex?")).toBe(true)
  expect(turn()).toMatchObject({ status: "sending", question: "What is Cortex?" })
  expect(store().takeQuestion("c-1")).toBe("What is Cortex?")
  expect(store().takeQuestion("c-1")).toBeNull()
  expect(turn()?.question).toBe("What is Cortex?")
})

it("drops a second question while the first is being answered", () => {
  send("first")
  expect(send("second")).toBe(false)
  expect(turn()?.question).toBe("first")
})

it("sends nothing without a session", () => {
  useAuthStore.setState({ accessToken: null })
  expect(send("hello")).toBe(false)
  expect(turn()).toBeUndefined()
})
