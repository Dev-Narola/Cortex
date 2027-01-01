/** The documents page: loading, empty, error, and the list with its filters and Retry. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { DocumentsView } from "@/app/(app)/app/documents/DocumentsView"
import { getApiClient } from "@/lib/auth/api-client"
import { FrontendError } from "@/lib/http/errors"
import type { Document } from "@/services/documents"

vi.mock("@/lib/auth/api-client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/auth/api-client")>("@/lib/auth/api-client")
  return {
    ...actual,
    getApiClient: vi.fn(),
  }
})

const getApiClientMock = vi.mocked(getApiClient)

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
}

function makeDoc(overrides: Partial<Document> = {}): Document {
  return {
    id: "d-1",
    title: "Hello.pdf",
    mime_type: "application/pdf",
    status: "indexed",
    created_at: "2025-01-01T00:00:00.000Z",
    ...overrides,
  }
}

describe("DocumentsView", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("renders the page header", () => {
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockReturnValue(new Promise(() => {})),
    } as never)
    render(<DocumentsView />, { wrapper: makeWrapper() })
    expect(screen.getByRole("heading", { name: /documents/i, level: 1 })).toBeInTheDocument()
  })

  it("says that it loads while the initial fetch is in flight", () => {
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockReturnValue(new Promise(() => {})),
    } as never)
    render(<DocumentsView />, { wrapper: makeWrapper() })
    expect(screen.getByText(/loading documents/i)).toBeInTheDocument()
  })

  it("renders the empty state when the backend returns 0 items", async () => {
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        items: [],
        total: 0,
        limit: 50,
        offset: 0,
      }),
    } as never)
    render(<DocumentsView />, { wrapper: makeWrapper() })
    expect(await screen.findByText(/no documents yet/i)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /^upload document$/i })).toBeInTheDocument()
  })

  it("renders the error state when the service rejects", async () => {
    getApiClientMock.mockReturnValue({
      get: vi
        .fn()
        .mockRejectedValue(new FrontendError({ kind: "server", status: 500, message: "boom" })),
    } as never)
    render(<DocumentsView />, { wrapper: makeWrapper() })
    expect(await screen.findByText(/the server hit an error/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/search documents/i)).not.toBeInTheDocument()
  })

  it("calls refetch when the Try again button is clicked", async () => {
    const get = vi
      .fn()
      .mockRejectedValueOnce(new FrontendError({ kind: "network", message: "offline" }))
      .mockResolvedValueOnce({
        items: [],
        total: 0,
        limit: 50,
        offset: 0,
      })
    getApiClientMock.mockReturnValue({ get } as never)
    const user = userEvent.setup()
    render(<DocumentsView />, { wrapper: makeWrapper() })
    const retry = await screen.findByRole("button", { name: /try again/i })
    await user.click(retry)
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2))
  })

  it("renders the table when the backend returns rows", async () => {
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        items: [
          makeDoc({ id: "a", title: "Alpha" }),
          makeDoc({ id: "b", title: "Bravo", status: "failed" }),
        ],
        total: 2,
        limit: 50,
        offset: 0,
      }),
    } as never)
    render(<DocumentsView />, { wrapper: makeWrapper() })
    expect(await screen.findByText("Alpha")).toBeInTheDocument()
    expect(screen.getByText("Bravo")).toBeInTheDocument()
    expect(screen.getByText("Failed", { selector: "td *" })).toBeInTheDocument()
  })

  it("narrows the list by status and by name, and back", async () => {
    const user = userEvent.setup()
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        items: [
          makeDoc({ id: "a", title: "Alpha" }),
          makeDoc({ id: "b", title: "Bravo", status: "failed" }),
        ],
        total: 2,
        limit: 50,
        offset: 0,
      }),
    } as never)
    render(<DocumentsView />, { wrapper: makeWrapper() })
    await user.click(await screen.findByRole("button", { name: /^failed\s*1$/i }))
    expect(screen.getByText("Bravo")).toBeInTheDocument()
    expect(screen.queryByText("Alpha")).toBeNull()

    await user.type(screen.getByLabelText(/search documents/i), "zzz")
    await user.click(screen.getByRole("button", { name: /clear filters/i }))
    expect(screen.getByText("Alpha")).toBeInTheDocument()
  })

  it("retries a failed document from its row", async () => {
    const user = userEvent.setup()
    const post = vi.fn().mockResolvedValue({ message: "queued" })
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        items: [makeDoc({ id: "b", title: "Bravo", status: "failed" })],
        total: 1,
        limit: 50,
        offset: 0,
      }),
      post,
    } as never)
    render(<DocumentsView />, { wrapper: makeWrapper() })
    await user.click(await screen.findByRole("button", { name: "Retry Bravo" }))
    await user.click(screen.getByRole("button", { name: "Retry" }))
    await waitFor(() => expect(post.mock.calls[0]?.[0]).toBe("/api/v1/documents/b/retry"))
  })
})
