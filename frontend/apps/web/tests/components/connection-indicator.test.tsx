import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { ConnectionIndicator } from "@/components/documents/ConnectionIndicator"

describe("ConnectionIndicator", () => {
  it.each([
    ["open", "Live"],
    ["connecting", "Connecting…"],
    ["closing", "No live updates"],
    ["closed", "No live updates"],
    ["polling", "Checking every 5 seconds"],
  ] as const)("says what %s means, and announces it", (state, text) => {
    render(<ConnectionIndicator state={state} />)
    expect(screen.getByRole("status")).toHaveTextContent(text)
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite")
  })

  it("shows nothing before the first connection", () => {
    const { container } = render(<ConnectionIndicator state="idle" />)
    expect(container).toBeEmptyDOMElement()
  })
})
