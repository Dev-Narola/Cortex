/** The documents list: badge, row, table, selection store, error, empty state and toolbar. */

import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { DocumentErrorState } from "@/components/documents/DocumentErrorState"
import { DocumentRow } from "@/components/documents/DocumentRow"
import { useDocumentSelectionStore } from "@/components/documents/DocumentSelectionStore"
import { DocumentStatusBadge } from "@/components/documents/DocumentStatusBadge"
import { DocumentToolbar } from "@/components/documents/DocumentToolbar"
import { DocumentsEmptyState } from "@/components/documents/DocumentsEmptyState"
import { DocumentsTable } from "@/components/documents/DocumentsTable"
import { DOCUMENT_STATUSES } from "@/lib/documents/status"
import { FrontendError } from "@/lib/http/errors"
import type { Document } from "@/services/documents"

function makeDoc(overrides: Partial<Document> = {}): Document {
  return {
    id: "d-1",
    title: "Quarterly Plan.pdf",
    mime_type: "application/pdf",
    status: "indexed",
    created_at: "2025-03-01T12:30:00.000Z",
    ...overrides,
  }
}

beforeEach(() => {
  useDocumentSelectionStore.getState().closeDetail()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("DocumentStatusBadge", () => {
  it("names every status", () => {
    for (const status of DOCUMENT_STATUSES) {
      const { container } = render(<DocumentStatusBadge status={status} />)
      const labelMap: Record<string, string> = {
        pending: "Pending",
        parsing: "Parsing",
        chunking: "Chunking",
        embedding: "Embedding",
        indexed: "Indexed",
        failed: "Failed",
      }
      expect(container).toHaveTextContent(labelMap[status]!)
    }
  })
})

describe("DocumentRow", () => {
  function renderRow(document: Document, onRetry?: (d: Document) => void) {
    const onOpen = vi.fn()
    render(
      <table>
        <tbody>
          <DocumentRow document={document} isSelected={false} onOpen={onOpen} onRetry={onRetry} />
        </tbody>
      </table>,
    )
    return onOpen
  }

  it("shows the title, the status, the type as a word and the date", () => {
    renderRow(makeDoc())
    expect(screen.getByText("Quarterly Plan.pdf")).toBeInTheDocument()
    expect(screen.getByText("Indexed")).toBeInTheDocument()
    expect(screen.getByText("PDF")).toHaveAttribute("title", "application/pdf")
    expect(screen.getByText(/2025/).tagName).toBe("TIME")
  })

  it("shows the stage of a document that is being processed", () => {
    renderRow(makeDoc({ status: "chunking" }))
    expect(screen.getByRole("progressbar", { name: "Chunking" })).toBeInTheDocument()
  })

  it("opens once, with the pointer on the row or the keyboard on the name", async () => {
    const user = userEvent.setup()
    const onOpen = renderRow(makeDoc({ id: "row-1" }))
    await user.click(screen.getByText("PDF"))
    expect(onOpen.mock.calls).toEqual([["row-1"]])

    screen.getByRole("button", { name: "Quarterly Plan.pdf" }).focus()
    await user.keyboard("{Enter}")
    expect(onOpen).toHaveBeenCalledTimes(2)
  })

  it("offers Retry on a failed document, without opening it", async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    const doc = makeDoc({ status: "failed" })
    const onOpen = renderRow(doc, onRetry)
    expect(screen.getByText("Failed")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /^retry/i }))
    expect(onRetry).toHaveBeenCalledWith(doc)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it("offers no Retry to users who may not change documents", () => {
    renderRow(makeDoc({ status: "failed" }))
    expect(screen.queryByRole("button", { name: /^retry/i })).toBeNull()
  })
})

describe("DocumentsTable", () => {
  it("renders the column headers", () => {
    render(<DocumentsTable documents={[makeDoc({ id: "a" }), makeDoc({ id: "b" })]} />)
    const table = screen.getByRole("table")
    const headerRow = within(table).getAllByRole("row")[0]!
    expect(within(headerRow).getByText("Name")).toBeInTheDocument()
    expect(within(headerRow).getByText("Status")).toBeInTheDocument()
    expect(within(headerRow).getByText("Type")).toBeInTheDocument()
    expect(within(headerRow).getByText("Added")).toBeInTheDocument()
  })

  it("renders one row per document", () => {
    render(
      <DocumentsTable
        documents={[
          makeDoc({ id: "a", title: "Alpha" }),
          makeDoc({ id: "b", title: "Bravo" }),
          makeDoc({ id: "c", title: "Charlie" }),
        ]}
      />,
    )
    expect(screen.getByText("Alpha")).toBeInTheDocument()
    expect(screen.getByText("Bravo")).toBeInTheDocument()
    expect(screen.getByText("Charlie")).toBeInTheDocument()
  })
})

describe("useDocumentSelectionStore", () => {
  it("opens and closes the detail of a document", () => {
    const store = useDocumentSelectionStore.getState()
    store.openDetail("d-1")
    expect(useDocumentSelectionStore.getState().selectedId).toBe("d-1")
    store.closeDetail()
    expect(useDocumentSelectionStore.getState().selectedId).toBeNull()
  })
})

describe("DocumentErrorState", () => {
  it("renders the network copy for a network error", () => {
    render(
      <DocumentErrorState
        error={new FrontendError({ kind: "network", message: "offline" })}
        onRetry={() => {}}
      />,
    )
    expect(screen.getByText(/can't reach cortex/i)).toBeInTheDocument()
  })

  it("renders the server copy for a 5xx", () => {
    render(
      <DocumentErrorState
        error={
          new FrontendError({
            kind: "server",
            status: 500,
            message: "boom",
          })
        }
        onRetry={() => {}}
      />,
    )
    expect(screen.getByText(/the server hit an error/i)).toBeInTheDocument()
  })

  it("renders the permission copy for a 401/403", () => {
    render(
      <DocumentErrorState
        error={
          new FrontendError({
            kind: "unauthorized",
            status: 401,
            message: "nope",
          })
        }
        onRetry={() => {}}
      />,
    )
    expect(screen.getByText(/you don't have access/i)).toBeInTheDocument()
  })

  it("renders the generic copy for an unknown error", () => {
    render(
      <DocumentErrorState
        error={
          new FrontendError({
            kind: "unknown",
            status: 418,
            message: "teapot",
          })
        }
        onRetry={() => {}}
      />,
    )
    expect(screen.getByText(/something went wrong/i)).toBeInTheDocument()
  })

  it("calls onRetry when the retry button is clicked", async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    render(
      <DocumentErrorState
        error={new FrontendError({ kind: "network", message: "x" })}
        onRetry={onRetry}
      />,
    )
    await user.click(screen.getByRole("button", { name: /try again/i }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
})

describe("DocumentsEmptyState", () => {
  it("calls onUpload from its button", async () => {
    const user = userEvent.setup()
    const onUpload = vi.fn()
    render(<DocumentsEmptyState onUpload={onUpload} />)
    expect(screen.getByText(/no documents yet/i)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /upload document/i }))
    expect(onUpload).toHaveBeenCalledOnce()
  })

  it("has no button for users who may not upload", () => {
    render(<DocumentsEmptyState />)
    expect(screen.getByText(/ask a workspace admin/i)).toBeInTheDocument()
    expect(screen.queryByRole("button")).toBeNull()
  })
})

describe("DocumentToolbar", () => {
  it("wires search, status filter and sort to the page state", async () => {
    const user = userEvent.setup()
    const onQueryChange = vi.fn()
    const onStatusChange = vi.fn()
    const onSortChange = vi.fn()
    render(
      <DocumentToolbar
        query=""
        onQueryChange={onQueryChange}
        status="all"
        onStatusChange={onStatusChange}
        counts={{ all: 3, indexed: 2, processing: 0, failed: 1 }}
        sort="newest"
        onSortChange={onSortChange}
      />,
    )
    await user.type(screen.getByLabelText(/search documents/i), "q")
    expect(onQueryChange).toHaveBeenCalledWith("q")

    const failed = screen.getByRole("button", { name: /failed/i })
    expect(failed).toHaveTextContent("Failed1")
    await user.click(failed)
    expect(onStatusChange).toHaveBeenCalledWith("failed")
    expect(screen.getByRole("button", { name: /^all/i })).toHaveAttribute("aria-pressed", "true")

    const sort = screen.getByRole("button", { name: /sort documents/i })
    expect(sort).toHaveTextContent(/newest/i)
    await user.click(sort)
    await user.click(screen.getByRole("menuitemradio", { name: /name/i }))
    expect(onSortChange).toHaveBeenCalledWith("name")
  })
})
