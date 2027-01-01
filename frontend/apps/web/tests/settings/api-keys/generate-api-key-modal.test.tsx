/** The form that creates an API key. */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { GenerateApiKeyModal } from "@/components/settings/api-keys/generate-api-key-modal"
import type { ApiKeyCreated } from "@/services/api-keys"

const postMock = vi.fn()

vi.mock("@/lib/auth/api-client", () => ({
  getApiClient: () => ({ get: vi.fn(), post: postMock, delete: vi.fn() }),
}))

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false },
    },
  })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
}

function Harness() {
  const [open, setOpen] = useState(true)
  return <GenerateApiKeyModal open={open} onOpenChange={setOpen} />
}

beforeEach(() => {
  postMock.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("GenerateApiKeyModal", () => {
  it("renders the modal when open=true", () => {
    render(<Harness />, { wrapper: makeWrapper() })
    expect(screen.getByTestId("generate-api-key-modal")).toBeInTheDocument()
    expect(screen.getByTestId("api-key-name-input")).toBeInTheDocument()
  })

  it("shows an inline error when the name is empty", async () => {
    render(<Harness />, { wrapper: makeWrapper() })
    fireEvent.click(screen.getByTestId("api-key-submit"))
    expect(
      await screen.findByTestId("api-key-name-error", {}, { timeout: 2000 }),
    ).toHaveTextContent(/required/i)
    expect(postMock).not.toHaveBeenCalled()
  })

  it("rejects names over 255 characters (mirrors backend's 1-255 cap)", async () => {
    render(<Harness />, { wrapper: makeWrapper() })
    const input = screen.getByTestId("api-key-name-input") as HTMLInputElement
    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )?.set
    nativeSetter?.call(input, "x".repeat(256))
    input.dispatchEvent(new Event("input", { bubbles: true }))
    fireEvent.click(screen.getByTestId("api-key-submit"))
    expect(
      await screen.findByTestId("api-key-name-error", {}, { timeout: 2000 }),
    ).toHaveTextContent(/255/i)
    expect(postMock).not.toHaveBeenCalled()
  })

  it("calls POST /api-keys with the trimmed name, then shows the key", async () => {
    const user = userEvent.setup()
    const created: ApiKeyCreated = {
      id: "k-new",
      tenant_id: "t-1",
      name: "CI Pipeline",
      scopes: [],
      last_used_at: null,
      revoked_at: null,
      created_at: "2026-08-19T00:00:00Z",
      raw_key: "cx_live_TESTONLY",
    }
    postMock.mockResolvedValueOnce(created)
    render(<Harness />, { wrapper: makeWrapper() })
    const input = screen.getByTestId("api-key-name-input")
    await user.type(input, "  CI Pipeline  ") // whitespace should be trimmed
    fireEvent.click(screen.getByTestId("api-key-submit"))
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith("/api/v1/api-keys", {
        name: "CI Pipeline",
        scopes: ["documents:read", "documents:write"],
      })
    })
    expect(await screen.findByTestId("api-key-reveal-value")).toHaveTextContent("cx_live_TESTONLY")
    expect(screen.queryByTestId("generate-api-key-modal")).not.toBeInTheDocument()
  })

  it("shows 'Creating key…' + disables the submit while in flight", async () => {
    const user = userEvent.setup()
    postMock.mockImplementationOnce(() => new Promise(() => {}))
    render(<Harness />, { wrapper: makeWrapper() })
    const input = screen.getByTestId("api-key-name-input")
    await user.type(input, "My Key")
    fireEvent.click(screen.getByTestId("api-key-submit"))
    await waitFor(() => {
      expect(screen.getByTestId("api-key-submit")).toHaveTextContent(/Creating key/i)
    })
    expect(screen.getByTestId("api-key-submit")).toBeDisabled()
  })

  it("preserves the name on a 422 error (recoverable error)", async () => {
    const user = userEvent.setup()
    const { ApiError } = await import("@cortex/api-client")
    postMock.mockRejectedValueOnce(new ApiError(422, { message: "Bad name" }))
    render(<Harness />, { wrapper: makeWrapper() })
    const input = screen.getByTestId("api-key-name-input") as HTMLInputElement
    await user.type(input, "Teammate")
    fireEvent.click(screen.getByTestId("api-key-submit"))
    await screen.findByTestId("api-key-name-error", {}, { timeout: 2000 })
    expect(input.value).toBe("Teammate")
  })
})
