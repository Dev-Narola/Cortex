/** The dialog that shows a new key once. */

import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiKeyReveal } from "@/components/settings/api-keys/api-key-reveal"
import type { ApiKeyCreated } from "@/services/api-keys"

const created: ApiKeyCreated = {
  id: "k-1",
  tenant_id: "t-1",
  name: "My Key",
  scopes: [],
  last_used_at: null,
  revoked_at: null,
  created_at: "2026-08-19T00:00:00Z",
  raw_key: "cx_live_TESTONLY_DO_NOT_LOG",
}

const writeTextMock = vi.fn()
const savedClipboard = (navigator as Navigator & { _cortexOrigClipboard?: unknown })
  ._cortexOrigClipboard

function installClipboard(behavior: "success" | "error") {
  writeTextMock.mockReset()
  if (behavior === "success") {
    writeTextMock.mockResolvedValueOnce(undefined)
  } else {
    writeTextMock.mockRejectedValueOnce(new Error("Permission denied"))
  }
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: writeTextMock },
  })
}

function restoreClipboard(): void {
  if (savedClipboard !== undefined) {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: savedClipboard,
    })
  } else {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: undefined,
    })
  }
}

beforeEach(() => {
  installClipboard("success")
})

afterEach(() => {
  vi.restoreAllMocks()
  restoreClipboard()
})

describe("ApiKeyReveal", () => {
  it("renders the raw key", () => {
    render(<ApiKeyReveal created={created} onClose={() => {}} />)
    expect(screen.getByTestId("api-key-reveal-modal")).toBeInTheDocument()
    const value = screen.getByTestId("api-key-reveal-value")
    expect(value).toHaveTextContent("cx_live_TESTONLY_DO_NOT_LOG")
  })

  it("renders nothing without a key", () => {
    render(<ApiKeyReveal created={null} onClose={() => {}} />)
    expect(screen.queryByTestId("api-key-reveal-modal")).not.toBeInTheDocument()
  })

  it("Done fires onClose so the parent can clear its raw-key state", () => {
    const onClose = vi.fn()
    render(<ApiKeyReveal created={created} onClose={onClose} />)
    fireEvent.click(screen.getByTestId("api-key-reveal-done"))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("Copy writes the raw key to the clipboard", async () => {
    render(<ApiKeyReveal created={created} onClose={() => {}} />)
    fireEvent.click(screen.getByRole("button", { name: /copy/i }))
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("cx_live_TESTONLY_DO_NOT_LOG")
    })
  })

  it("when the browser refuses to copy, keeps the key on screen and says what to do", async () => {
    installClipboard("error")
    render(<ApiKeyReveal created={created} onClose={() => {}} />)
    fireEvent.click(screen.getByRole("button", { name: /copy/i }))
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalled()
    })
    expect(screen.getByTestId("api-key-reveal-value")).toHaveTextContent(
      "cx_live_TESTONLY_DO_NOT_LOG",
    )
    expect(await screen.findByRole("alert")).toHaveTextContent(/press ctrl\+c/i)
  })
})
