import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { Container, PageHeader, Section } from "./index"

describe("PageHeader", () => {
  it("renders title + description + actions", () => {
    render(
      <PageHeader
        title="Settings"
        description="Manage your account"
        actions={<button type="button">Save</button>}
      />,
    )
    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument()
    expect(screen.getByText("Manage your account")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument()
  })
})

describe("Section", () => {
  it("renders a <section> with aria-labelledby pointing at the title", () => {
    render(
      <Section title="Profile" data-testid="section">
        Body
      </Section>,
    )
    const section = screen.getByTestId("section")
    const heading = screen.getByRole("heading", { level: 2, name: "Profile" })
    expect(section.tagName).toBe("SECTION")
    expect(section.getAttribute("aria-labelledby")).toBe(heading.id)
  })
})

describe("Container", () => {
  it("renders the size axis", () => {
    render(
      <Container size="md" data-testid="c">
        Body
      </Container>,
    )
    expect(screen.getByTestId("c").className).toMatch(/max-w-4xl/)
  })
  it("narrow density tightens the mobile padding", () => {
    render(
      <Container density="narrow" data-testid="c">
        Body
      </Container>,
    )
    expect(screen.getByTestId("c").className).toMatch(/px-2 sm:px-4/)
  })
})
