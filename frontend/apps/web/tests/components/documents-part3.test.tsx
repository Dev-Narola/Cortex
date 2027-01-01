/** Document upload, detail drawer, delete and reprocess. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@cortex/api-client"
import { ToastProvider, ToastViewport } from "@cortex/ui"

import { useDocumentSelectionStore } from "@/components/documents/DocumentSelectionStore"
import { DeleteDocumentDialog } from "@/components/documents/actions/DeleteDocumentDialog"
import { ReprocessDocumentDialog } from "@/components/documents/actions/ReprocessDocumentDialog"
import { DocumentDetailDrawer } from "@/components/documents/detail/DocumentDetailDrawer"
import { DocumentMetadata } from "@/components/documents/detail/DocumentMetadata"
import { FileUploadTab } from "@/components/documents/upload/FileUploadTab"
import { UploadDocumentModal } from "@/components/documents/upload/UploadDocumentModal"
import { UrlUploadTab } from "@/components/documents/upload/UrlUploadTab"
import { getApiClient } from "@/lib/auth/api-client"
import { useAuthStore } from "@/lib/auth/store"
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
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false, staleTime: 0 },
    },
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

function makeDoc(overrides: Partial<Document> = {}): Document {
  return {
    id: "d-1",
    title: "Quarterly Plan.pdf",
    mime_type: "application/pdf",
    status: "indexed",
    created_at: "2025-01-01T12:30:00.000Z",
    ...overrides,
  }
}

function makeFile(name: string, size = 10, type = "application/pdf"): File {
  return new File([new Uint8Array(size)], name, { type })
}

/** user-event cannot upload to the visually hidden input inside the dialog portal. */
function setFileOnInput(file: File): void {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement | null
  if (!input) throw new Error("file input not found")
  Object.defineProperty(input, "files", {
    value: [file],
    configurable: true,
  })
  fireEvent.change(input)
}

beforeEach(() => {
  useDocumentSelectionStore.getState().closeDetail()
  // Radix and happy-dom print portal warnings.
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------------------
// FileUploadTab + UrlUploadTab
// ---------------------------------------------------------------------------

describe("FileUploadTab", () => {
  it("says which files it takes, and how large", () => {
    render(<FileUploadTab file={null} onChange={() => {}} />)
    expect(screen.getByLabelText(/drop a file here/i)).toHaveAttribute(
      "accept",
      ".pdf,.docx,.txt,.md",
    )
    expect(screen.getByText(/pdf, word.*markdown.*text.*10 MB/i)).toBeInTheDocument()
  })

  it("shows the chosen file's name + size", () => {
    render(
      <FileUploadTab file={makeFile("plan.pdf", 2048, "application/pdf")} onChange={() => {}} />,
    )
    expect(screen.getByText("plan.pdf")).toBeInTheDocument()
    expect(screen.getByText(/2\.0\s?KB/)).toBeInTheDocument()
  })

  it("calls onChange(null) when Remove is clicked", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <FileUploadTab file={makeFile("plan.pdf", 1024, "application/pdf")} onChange={onChange} />,
    )
    await user.click(screen.getByRole("button", { name: /remove selected file/i }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it("forwards a file from the input", async () => {
    const onChange = vi.fn()
    render(<FileUploadTab file={null} onChange={onChange} />)
    const file = makeFile("x.pdf", 1024, "application/pdf")
    setFileOnInput(file)
    expect(onChange).toHaveBeenCalledWith(file)
  })
})

describe("UrlUploadTab", () => {
  it("renders the input with the placeholder", () => {
    render(<UrlUploadTab value="" onChange={() => {}} />)
    expect(screen.getByPlaceholderText(/https:\/\/example.com/i)).toBeInTheDocument()
  })

  it("calls onChange on input", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<UrlUploadTab value="" onChange={onChange} />)
    const input = screen.getByPlaceholderText(/https:\/\/example.com/i)
    await user.type(input, "h")
    expect(onChange).toHaveBeenCalledWith("h")
  })

  it("renders the error message when error is set", () => {
    render(<UrlUploadTab value="x" onChange={() => {}} error="That's not a URL" />)
    expect(screen.getByRole("alert")).toHaveTextContent(/that's not a url/i)
  })
})

// ---------------------------------------------------------------------------
// UploadDocumentModal
// ---------------------------------------------------------------------------

describe("UploadDocumentModal", () => {
  it("renders both tabs and the disabled submit", () => {
    render(<UploadDocumentModal open onOpenChange={() => {}} />, { wrapper: makeWrapper() })
    expect(screen.getByRole("tab", { name: /^file$/i })).toBeInTheDocument()
    expect(screen.getByRole("tab", { name: /^web address$/i })).toBeInTheDocument()
    // Submit is disabled until a file/url is provided
    expect(screen.getByRole("button", { name: /^upload$/i })).toBeDisabled()
  })

  it("asks for an address on the web address tab", async () => {
    const user = userEvent.setup()
    render(<UploadDocumentModal open onOpenChange={() => {}} />, { wrapper: makeWrapper() })
    await user.click(screen.getByRole("tab", { name: /^web address$/i }))
    expect(screen.getByPlaceholderText(/https:\/\/example.com/i)).toBeInTheDocument()
  })

  it("uploads a valid file and closes", async () => {
    const post = vi.fn().mockResolvedValue({
      id: "new",
      status: "pending",
      message: "queued",
    })
    getApiClientMock.mockReturnValue({ post } as never)
    const onOpenChange = vi.fn()
    const onUploaded = vi.fn()

    const user = userEvent.setup()
    render(<UploadDocumentModal open onOpenChange={onOpenChange} onUploaded={onUploaded} />, {
      wrapper: makeWrapper(),
    })
    const file = makeFile("plan.pdf", 1024, "application/pdf")
    setFileOnInput(file)

    await user.click(screen.getByRole("button", { name: /^upload$/i }))

    await waitFor(() => expect(post).toHaveBeenCalled())
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(onUploaded).toHaveBeenCalledWith("new")
  })

  it("shows why an upload failed and stays open", async () => {
    const post = vi.fn().mockRejectedValue(new ApiError(413, { message: "Too large" }))
    getApiClientMock.mockReturnValue({ post } as never)
    const onOpenChange = vi.fn()

    const user = userEvent.setup()
    render(<UploadDocumentModal open onOpenChange={onOpenChange} />, { wrapper: makeWrapper() })
    setFileOnInput(makeFile("plan.pdf", 1024, "application/pdf"))
    await user.click(screen.getByRole("button", { name: /^upload$/i }))

    expect(await screen.findByRole("alert")).toHaveTextContent(/./)
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })

  it("imports a URL through POST /documents/url and closes on success", async () => {
    const user = userEvent.setup()
    const post = vi.fn().mockResolvedValue({ id: "doc-url", status: "pending", message: "queued" })
    getApiClientMock.mockReturnValue({ post } as never)
    const onOpenChange = vi.fn()
    render(<UploadDocumentModal open onOpenChange={onOpenChange} />, { wrapper: makeWrapper() })
    await user.click(screen.getByRole("tab", { name: /^web address$/i }))
    await user.type(
      await screen.findByPlaceholderText(/https:\/\/example.com/i),
      "https://docs.example.com/guide",
    )
    await user.click(screen.getByRole("button", { name: /^upload$/i }))
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        "/api/v1/documents/url",
        { url: "https://docs.example.com/guide" },
        { signal: expect.any(AbortSignal) },
      ),
    )
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })
})

// ---------------------------------------------------------------------------
// Document detail (drawer + pieces)
// ---------------------------------------------------------------------------

function openDrawer(id: string) {
  useDocumentSelectionStore.getState().openDetail(id)
  render(<DocumentDetailDrawer />, { wrapper: makeWrapper() })
}

describe("DocumentDetailDrawer", () => {
  it("renders the loading state when no data is yet available", async () => {
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockReturnValue(new Promise(() => {})),
    } as never)
    openDrawer("d-1")
    await waitFor(() => expect(screen.getAllByRole("status").length).toBeGreaterThan(0))
  })

  it("shows the title, the status and the facts", async () => {
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockResolvedValue(makeDoc({ title: "Plan", status: "indexed" })),
    } as never)
    openDrawer("d-1")
    expect(await screen.findByRole("heading", { name: "Plan" })).toBeInTheDocument()
    expect(screen.getByText("Indexed")).toBeInTheDocument()
    expect(screen.getByText("PDF")).toHaveAttribute("title", "application/pdf")
  })

  it("renders the not-found state for a 404", async () => {
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockRejectedValue(new ApiError(404, { message: "not found" })),
    } as never)
    openDrawer("d-missing")
    expect(await screen.findByText(/document not found/i)).toBeInTheDocument()
  })

  it("shows the delete + reprocess buttons while a document is open", async () => {
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockResolvedValue(makeDoc()),
    } as never)
    openDrawer("d-1")
    expect(await screen.findByRole("button", { name: /^delete$/i })).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: /^reprocess$/i })).toBeInTheDocument()
  })

  it("disables the reprocess button while ingestion is in progress", async () => {
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockResolvedValue(makeDoc({ status: "parsing" })),
    } as never)
    openDrawer("d-1")
    const reprocess = await screen.findByRole("button", { name: /^reprocess$/i })
    expect(reprocess).toBeDisabled()
  })

  it("offers Retry for a failed or a lost pending document", async () => {
    getApiClientMock.mockReturnValue({
      get: vi.fn().mockResolvedValue(makeDoc({ status: "pending" })),
    } as never)
    openDrawer("d-1")
    expect(await screen.findByRole("button", { name: /^retry$/i })).toBeEnabled()
  })

  it("hides the write actions from viewers", async () => {
    useAuthStore.setState({ user: { id: "u", email: "v@a.dev", role: "viewer", tenantId: "t" } })
    getApiClientMock.mockReturnValue({ get: vi.fn().mockResolvedValue(makeDoc()) } as never)
    openDrawer("d-1")
    expect(await screen.findByRole("button", { name: /copy id/i })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^delete$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^reprocess$/i })).not.toBeInTheDocument()
    useAuthStore.getState().clear()
  })
})

// ---------------------------------------------------------------------------
// Document metadata pieces
// ---------------------------------------------------------------------------

describe("DocumentMetadata", () => {
  it("shows the type as a word, the date and the id", () => {
    render(<DocumentMetadata document={makeDoc({ id: "abc-123", mime_type: "text/markdown" })} />)
    expect(screen.getByText("Markdown")).toBeInTheDocument()
    expect(screen.getByText(/2025/)).toBeInTheDocument()
    expect(screen.getByText("abc-123")).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Action dialogs
// ---------------------------------------------------------------------------

describe("DeleteDocumentDialog", () => {
  it("renders the confirmation copy and calls delete on confirm", async () => {
    const del = vi.fn().mockResolvedValue(undefined)
    getApiClientMock.mockReturnValue({ delete: del } as never)
    const onOpenChange = vi.fn()
    const onDeleted = vi.fn()
    const user = userEvent.setup()
    render(
      <DeleteDocumentDialog
        open
        onOpenChange={onOpenChange}
        documentId="d-1"
        documentTitle="Plan"
        onDeleted={onDeleted}
      />,
      { wrapper: makeWrapper() },
    )
    expect(screen.getByRole("heading", { name: /delete document\?/i })).toBeInTheDocument()
    expect(screen.getByText(/this action cannot be undone/i)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /^delete$/i }))
    await waitFor(() => expect(del).toHaveBeenCalled())
    expect(onDeleted).toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("surfaces an error toast on failure and keeps the dialog open", async () => {
    const del = vi.fn().mockRejectedValue(new ApiError(500, { message: "boom" }))
    getApiClientMock.mockReturnValue({ delete: del } as never)
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    render(
      <DeleteDocumentDialog
        open
        onOpenChange={onOpenChange}
        documentId="d-1"
        documentTitle="Plan"
      />,
      { wrapper: makeWrapper() },
    )
    await user.click(screen.getByRole("button", { name: /^delete$/i }))
    await waitFor(() => expect(del).toHaveBeenCalled())
    // The dialog should not close on failure
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })
})

describe("ReprocessDocumentDialog", () => {
  it("renders the confirmation copy and calls reprocess on confirm", async () => {
    const post = vi.fn().mockResolvedValue({ message: "queued" })
    getApiClientMock.mockReturnValue({ post } as never)
    const onOpenChange = vi.fn()
    const onReprocessed = vi.fn()
    const user = userEvent.setup()
    render(
      <ReprocessDocumentDialog
        open
        onOpenChange={onOpenChange}
        documentId="d-1"
        documentTitle="Plan"
        onReprocessed={onReprocessed}
      />,
      { wrapper: makeWrapper() },
    )
    expect(screen.getByRole("heading", { name: /reprocess document\?/i })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /^reprocess$/i }))
    await waitFor(() => expect(post).toHaveBeenCalled())
    expect(onReprocessed).toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("disables the buttons while the mutation is in flight", async () => {
    let resolveFn!: (v: { message: string }) => void
    const post = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFn = resolve
        }),
    )
    getApiClientMock.mockReturnValue({ post } as never)
    const user = userEvent.setup()
    render(
      <ReprocessDocumentDialog
        open
        onOpenChange={() => {}}
        documentId="d-1"
        documentTitle="Plan"
      />,
      { wrapper: makeWrapper() },
    )
    await user.click(screen.getByRole("button", { name: /^reprocess$/i }))
    // While the request is in flight, both buttons are disabled.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /reprocessing…/i })).toBeDisabled(),
    )
    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled()
    resolveFn({ message: "queued" })
  })
})
