/** The parts of a conversation: list, field, header, and how they fit together. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ToastProvider, ToastViewport } from "@cortex/ui"

import { ChatErrorState } from "@/components/chat/ChatErrorState"
import { ChatLayout } from "@/components/chat/ChatLayout"
import { ConversationHeader } from "@/components/chat/ConversationHeader"
import { MessageInput } from "@/components/chat/MessageInput"
import { MessageList } from "@/components/chat/MessageList"
import { useDocumentSelectionStore } from "@/components/documents/DocumentSelectionStore"
import { type ActiveStream, useConversationStreamStore } from "@/hooks/chat/conversationStreamStore"
import { getApiClient } from "@/lib/auth/api-client"
import { useAuthStore } from "@/lib/auth/store"
import type { Message } from "@/types/conversation"

vi.mock("@/lib/auth/api-client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/auth/api-client")>("@/lib/auth/api-client")
  return { ...actual, getApiClient: vi.fn() }
})

const getApiClientMock = vi.mocked(getApiClient)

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

function makeMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: "m-1",
    conversationId: "c-1",
    role: "user",
    content: "Hello",
    tokenCount: 0,
    retrievedChunkIds: [],
    modelName: null,
    createdAt: "2025-01-01T12:30:00.000Z",
    ...overrides,
  }
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

const ANSWERED = [
  makeMessage({ id: "m-1", role: "user", content: "How often?" }),
  makeMessage({
    id: "m-2",
    role: "assistant",
    content: "Every 2,000 hours [1]. Nobody knows who did it [2].",
    citations: [
      {
        index: 1,
        documentId: "d-1",
        chunkId: "k-1",
        documentTitle: "Manual.pdf",
        chunkIndex: 3,
        score: 0.9,
        excerpt: "Replace the seal after 2,000 operating hours.",
      },
    ],
  }),
]

function list(props: Partial<React.ComponentProps<typeof MessageList>> = {}) {
  return render(
    <MessageList
      messages={ANSWERED}
      stream={null}
      conversationId="c-1"
      isBusy={false}
      {...props}
    />,
    { wrapper: makeWrapper() },
  )
}

describe("MessageList", () => {
  it("shows a question, its answer and the sources beside it", () => {
    list()
    expect(screen.getByRole("article", { name: "Question" })).toHaveTextContent("How often?")
    const sources = within(screen.getByRole("complementary", { name: "Sources" }))
    expect(sources.getByText("Manual.pdf")).toBeInTheDocument()
    expect(sources.getByText("Passage 4")).toBeInTheDocument()
    expect(sources.getByText(/after 2,000 operating hours/)).toBeInTheDocument()
  })

  it("opens a source from its number in the text, and the document from there", async () => {
    const user = userEvent.setup()
    list()
    const source = screen.getByRole("button", { name: /Manual\.pdf.*Passage 4/ })
    expect(source).toHaveAttribute("aria-expanded", "false")
    const number = screen.getByRole("button", { name: "Source 1: Manual.pdf" })
    number.focus()
    await user.keyboard("{Enter}")
    expect(number).toHaveAttribute("aria-pressed", "true")
    expect(source).toHaveAttribute("aria-expanded", "true")
    await user.click(screen.getByRole("button", { name: "Open document" }))
    expect(useDocumentSelectionStore.getState().selectedId).toBe("d-1")
    await user.click(source)
    expect(source).toHaveAttribute("aria-expanded", "false")
  })

  it("shows the growing answer, then keeps it until the saved one is there", () => {
    const stream = {
      conversationId: "c-1",
      status: "streaming",
      content: "",
      citations: [],
      assistantMessageId: "m-9",
      question: "And then?",
      error: null,
    } as unknown as ActiveStream
    const { rerender } = list({ stream })
    expect(screen.getByText("Looking in your documents…")).toBeInTheDocument()
    expect(screen.getByText("And then?")).toBeInTheDocument()
    const again = (s: ActiveStream, messages = ANSWERED) =>
      rerender(<MessageList messages={messages} stream={s} conversationId="c-1" isBusy={false} />)
    again({ ...stream, content: "Half an" })
    expect(screen.getByText("Half an")).toBeInTheDocument()
    again({ ...stream, status: "completed", content: "All of it" })
    expect(screen.getByText("All of it")).toBeInTheDocument()
    const asked = [...ANSWERED, makeMessage({ id: "m-8", role: "user", content: "And then?" })]
    again({ ...stream, content: "All of it" }, asked)
    expect(screen.getAllByText("And then?")).toHaveLength(1)
    again({ ...stream, status: "completed", content: "All of it" }, [
      ...asked,
      makeMessage({ id: "m-9", role: "assistant", content: "All of it" }),
    ])
    expect(screen.getAllByText("All of it")).toHaveLength(1)
    expect(screen.getAllByText("And then?")).toHaveLength(1)
  })

  it("keeps a question that was never saved, and Retry asks that one again", async () => {
    const store = useConversationStreamStore.getState()
    store.beginTurn("c-1", "And then?")
    store.markInterrupted("c-1")
    useAuthStore.setState({ accessToken: "jwt" })
    list({ stream: useConversationStreamStore.getState().streams.get("c-1") })
    expect(screen.getByText("And then?")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Retry the interrupted response" }))
    expect(useConversationStreamStore.getState().streams.get("c-1")).toMatchObject({
      status: "sending",
      question: "And then?",
    })
  })
})

describe("MessageInput", () => {
  it("disables the Send button when the value is empty", () => {
    render(<MessageInput value="" onChange={() => {}} onSubmit={() => {}} />, {
      wrapper: makeWrapper(),
    })
    const send = screen.getByRole("button", { name: /send question/i })
    expect(send).toBeDisabled()
  })

  it("enables the Send button when the value has content", () => {
    render(<MessageInput value="hello" onChange={() => {}} onSubmit={() => {}} />, {
      wrapper: makeWrapper(),
    })
    const send = screen.getByRole("button", { name: /send question/i })
    expect(send).not.toBeDisabled()
  })

  it("calls onSubmit with the trimmed value on plain Enter", async () => {
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    render(<MessageInput value="hi" onChange={() => {}} onSubmit={onSubmit} />, {
      wrapper: makeWrapper(),
    })
    const textarea = screen.getByLabelText(/^your question$/i)
    textarea.focus()
    await user.keyboard("{Enter}")
    expect(onSubmit).toHaveBeenCalledWith("hi")
  })

  it("does not submit on Shift+Enter (newline instead)", async () => {
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    render(<MessageInput value="hi" onChange={() => {}} onSubmit={onSubmit} />, {
      wrapper: makeWrapper(),
    })
    const textarea = screen.getByLabelText(/^your question$/i)
    textarea.focus()
    await user.keyboard("{Shift>}{Enter}{/Shift}")
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it("does not submit when the value is whitespace only", async () => {
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    render(<MessageInput value="   " onChange={() => {}} onSubmit={onSubmit} />, {
      wrapper: makeWrapper(),
    })
    const textarea = screen.getByLabelText(/^your question$/i)
    textarea.focus()
    await user.keyboard("{Enter}")
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it("blocks a message over the server's 8,000 characters and says why", () => {
    const onSubmit = vi.fn()
    const input = (value: string) => (
      <MessageInput value={value} onChange={() => {}} onSubmit={onSubmit} />
    )
    const { rerender } = render(input("x".repeat(8000)), { wrapper: makeWrapper() })
    expect(screen.getByRole("button", { name: /send question/i })).toBeEnabled()

    rerender(input("x".repeat(8003)))
    expect(screen.getByRole("alert")).toHaveTextContent("3 characters too long")
    expect(screen.getByRole("button", { name: /send question/i })).toBeDisabled()
    fireEvent.keyDown(screen.getByLabelText(/^your question$/i), { key: "Enter" })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it("calls onChange on input", async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<MessageInput value="" onChange={onChange} onSubmit={() => {}} />, {
      wrapper: makeWrapper(),
    })
    const textarea = screen.getByLabelText(/^your question$/i)
    await user.type(textarea, "h")
    expect(onChange).toHaveBeenCalledWith("h")
  })
})

describe("ChatErrorState", () => {
  it("renders the title + a Try again retry button", () => {
    const onRetry = vi.fn()
    render(<ChatErrorState onRetry={onRetry} />)
    expect(screen.getByText(/we couldn't load this conversation/i)).toBeInTheDocument()
    const retry = screen.getByRole("button", { name: /try again/i })
    expect(retry).toBeInTheDocument()
  })

  it("calls onRetry when the Try again button is clicked", async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(<ChatErrorState onRetry={onRetry} />)
    await user.click(screen.getByRole("button", { name: /try again/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe("ConversationHeader", () => {
  it("renders the title (or 'New conversation' fallback)", () => {
    render(<ConversationHeader title="Architecture" />, {
      wrapper: makeWrapper(),
    })
    expect(screen.getByRole("heading", { name: /architecture/i })).toBeInTheDocument()
  })

  it("falls back to 'New conversation' when no title is provided", () => {
    render(<ConversationHeader title={null} />, { wrapper: makeWrapper() })
    expect(screen.getByRole("heading", { name: /new conversation/i })).toBeInTheDocument()
  })

  it("New does not create an empty conversation: that happens with the first message", async () => {
    const post = vi.fn()
    getApiClientMock.mockReturnValue({ post } as never)
    const user = userEvent.setup()
    render(<ConversationHeader title={null} />, { wrapper: makeWrapper() })
    await user.click(screen.getByRole("button", { name: /start a new conversation/i }))
    expect(post).not.toHaveBeenCalled()
  })
})

describe("ChatLayout", () => {
  it("composes header + empty state + input", () => {
    const onSend = vi.fn()
    render(<ChatLayout title={null} onSend={onSend} conversationId="c-1" />, {
      wrapper: makeWrapper(),
    })
    // Header (heading)
    expect(screen.getByRole("heading", { name: /new conversation/i })).toBeInTheDocument()
    // Empty state
    expect(screen.getByRole("heading", { name: /what do you want to know/i })).toBeInTheDocument()
    // Input
    expect(screen.getByLabelText(/^your question$/i)).toBeInTheDocument()
  })

  it("renders bubbles for each message", () => {
    render(
      <ChatLayout
        title="Architecture"
        conversationId="c-1"
        messages={[
          makeMessage({ id: "m-1", role: "user", content: "Hi" }),
          makeMessage({ id: "m-2", role: "assistant", content: "Hello" }),
        ]}
      />,
      { wrapper: makeWrapper() },
    )
    expect(screen.getByText("Hi")).toBeInTheDocument()
    expect(screen.getByText("Hello")).toBeInTheDocument()
  })

  it("passes the input through to onSend and clears the draft", async () => {
    const onSend = vi.fn()
    const user = userEvent.setup()
    render(<ChatLayout title={null} onSend={onSend} conversationId="c-1" />, {
      wrapper: makeWrapper(),
    })
    const textarea = screen.getByLabelText(/^your question$/i)
    await user.type(textarea, "What does Cortex do?")
    textarea.focus()
    await user.keyboard("{Enter}")
    expect(onSend).toHaveBeenCalledWith("What does Cortex do?")
    // Draft is cleared after send.
    expect((textarea as HTMLTextAreaElement).value).toBe("")
  })
})
