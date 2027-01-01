import { render, screen } from "@testing-library/react"
import { expect, it } from "vitest"

import { ConversationSkeleton } from "@/components/chat/ConversationSkeleton"

it("tells screen readers that the conversation is loading", () => {
  render(<ConversationSkeleton />)
  expect(screen.getByRole("status", { name: "Loading conversation" })).toHaveAttribute(
    "aria-busy",
    "true",
  )
})
