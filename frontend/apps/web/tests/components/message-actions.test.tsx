/** MessageActions: copy and regenerate under a finished answer. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ToastProvider, ToastViewport } from "@cortex/ui"

import { MessageActions } from "@/components/chat/MessageActions"
import { useConversationStreamStore } from "@/hooks/chat/conversationStreamStore"

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>
      <ToastProvider>
        {children}
        <ToastViewport />
      </ToastProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  useConversationStreamStore.getState().resetAll()
  // Save the existing clipboard stub so the
  // afterEach can restore it. happy-dom
  // already ships one, but tests below
  // override it per-case.
  if (
    typeof navigator !== "undefined" &&
    !(navigator as Navigator & { _cortexOrigClipboard?: unknown })._cortexOrigClipboard
  ) {
    ;(navigator as Navigator & { _cortexOrigClipboard?: unknown })._cortexOrigClipboard =
      navigator.clipboard
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  // Restore the original clipboard (happy-dom's
  // default) so tests don't leak their stub into
  // each other.
  const orig = (navigator as Navigator & { _cortexOrigClipboard?: unknown })._cortexOrigClipboard
  if (orig !== undefined) {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: orig,
    })
  }
})

const actions = (props: Partial<React.ComponentProps<typeof MessageActions>> = {}) =>
  render(
    <MessageActions
      content="the answer"
      isBusy={false}
      conversationId="c-1"
      question="the question"
      {...props}
    />,
    { wrapper: makeWrapper() },
  )

describe("MessageActions", () => {
  it("copies the text of the answer and says so", async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
    actions()
    await user.click(screen.getByRole("button", { name: /copy answer/i }))
    expect(await screen.findByText("Copied")).toBeInTheDocument()
    expect(writeText).toHaveBeenCalledWith("the answer")
  })

  it("says so when copying fails", async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockRejectedValue(new Error("denied"))
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
    actions()
    await user.click(screen.getByRole("button", { name: /copy answer/i }))
    expect(await screen.findByRole("status")).toHaveTextContent(/denied|couldn't copy/i)
  })

  it("offers a new answer only when the question is known", () => {
    actions({ question: undefined })
    expect(screen.queryByRole("button", { name: /regenerate answer/i })).toBeNull()
  })

  it("is off while an answer is being written", () => {
    actions({ isBusy: true })
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled()
  })
})
