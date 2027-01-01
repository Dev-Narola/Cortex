import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { EXAMPLES } from "@/components/marketing/examples"
import { Specimen } from "@/components/marketing/specimen"

const number = (n: number) => screen.getByRole("button", { name: new RegExp(`^Source ${n}:`) })

describe("Specimen", () => {
  it("is labelled as an example and opens with the first source", () => {
    render(<Specimen />)
    expect(screen.getByRole("region", { name: "Example answer" })).toBeInTheDocument()
    expect(screen.getByText(/the text is prepared, nothing is sent/i)).toBeInTheDocument()
    expect(number(1)).toHaveAttribute("aria-pressed", "true")
    expect(number(2)).toHaveAttribute("aria-pressed", "false")
  })

  it("describes each number with the passage that proves its statement", () => {
    render(<Specimen />)
    EXAMPLES[0].statements.forEach((s, i) => {
      const button = number(i + 1)
      expect(button.parentElement).toHaveTextContent(s.text)
      const passage = document.getElementById(button.getAttribute("aria-describedby") ?? "")
      expect(passage).toHaveTextContent(s.document)
      expect(passage).toHaveTextContent(s.excerpt)
      expect(passage?.querySelector("mark")).toHaveTextContent(s.proof)
    })
  })

  it("shows a source on click and on hover", async () => {
    const user = userEvent.setup()
    render(<Specimen />)
    await user.click(number(2))
    expect(number(2)).toHaveAttribute("aria-pressed", "true")
    await user.hover(number(3))
    expect(number(3)).toHaveAttribute("aria-pressed", "true")
    expect(number(2)).toHaveAttribute("aria-pressed", "false")
  })

  it("shows a source when the keyboard reaches its number", async () => {
    const user = userEvent.setup()
    render(<Specimen />)
    await user.tab()
    await user.tab()
    expect(number(2)).toHaveFocus()
    expect(number(2)).toHaveAttribute("aria-pressed", "true")
  })

  it("switches to another question and starts at its first source", async () => {
    const user = userEvent.setup()
    render(<Specimen />)
    await user.click(number(3))
    const other = EXAMPLES[1] as (typeof EXAMPLES)[0]
    await user.click(screen.getByRole("button", { name: other.question }))

    expect(screen.getByRole("button", { name: other.question })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(number(1)).toHaveAttribute("aria-pressed", "true")
    const sources = within(screen.getByRole("list", { name: "Sources" }))
    expect(sources.getAllByRole("listitem")).toHaveLength(other.statements.length)
    expect(sources.getByText(other.statements[0]?.proof ?? "")).toBeInTheDocument()
  })
})
