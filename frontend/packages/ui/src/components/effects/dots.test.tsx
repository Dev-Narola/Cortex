import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { DotMeter, DotNumber, TickScale } from "./Dots"

/** Every dot and tick of a drawing is one move, so the moves can be counted. */
const count = (path: Element | null | undefined) =>
  path?.getAttribute("d")?.match(/M/g)?.length ?? 0

describe("DotNumber", () => {
  it("draws every character of a number, a count and a cost, and says it in words", () => {
    for (const value of ["0123456789", "1.5K", "2M", "3B", "98%", "$1,234.56", "<$0.01", "—"]) {
      const { container, unmount } = render(<DotNumber value={value} />)
      const parts = [...value].map((c) => {
        const one = render(<DotNumber value={c} />)
        const dots = count(one.container.querySelector("path"))
        one.unmount()
        expect(dots, `"${c}" has no drawing`).toBeGreaterThan(0)
        return dots
      })
      expect(count(container.querySelector("path"))).toBe(parts.reduce((a, b) => a + b))
      expect(screen.getByText(value)).toHaveClass("sr-only")
      unmount()
    }
  })
})

describe("DotMeter", () => {
  it.each([
    [0, 0],
    [0.5, 54],
    [1 / 80, 3],
    [79 / 80, 105],
    [1, 108],
    [7, 108],
  ])("a share of %s lights %s of 108 dots", (share, lit) => {
    const { container } = render(<DotMeter share={share} />)
    const [bright, rest] = container.querySelectorAll("path")
    expect(count(bright)).toBe(lit)
    expect(count(rest)).toBe(108 - lit)
  })
})

describe("TickScale", () => {
  it("has one line per day, and today stands apart", () => {
    const { container } = render(<TickScale count={31} at={2} />)
    const [others, today] = container.querySelectorAll("path")
    expect(count(others)).toBe(30)
    expect(today?.getAttribute("d")).toBe("M6 1V20")
  })
})
