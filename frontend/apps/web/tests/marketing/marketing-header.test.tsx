import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { SECTION_LINKS } from "@/components/marketing/links"
import { MarketingHeader } from "@/components/marketing/marketing-header"

describe("MarketingHeader", () => {
  it("links to the sections, to log in and to sign up", () => {
    render(<MarketingHeader />)
    const nav = screen.getByRole("navigation", { name: /marketing navigation/i })
    for (const l of SECTION_LINKS) {
      expect(within(nav).getByRole("link", { name: l.label })).toHaveAttribute("href", l.href)
    }
    expect(screen.getByRole("link", { name: "Cortex home" })).toHaveAttribute("href", "/")
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login")
    expect(screen.getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/register")
  })

  it("has the same links in the menu; Escape closes it and gives the focus back", async () => {
    const user = userEvent.setup()
    render(<MarketingHeader />)
    const button = screen.getByRole("button", { name: "Open menu" })
    await user.click(button)

    const menu = within(screen.getByRole("dialog", { name: "Menu" }))
    for (const l of [...SECTION_LINKS, { href: "/login", label: "Log in" }]) {
      expect(menu.getByRole("link", { name: l.label })).toHaveAttribute("href", l.href)
    }

    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    await waitFor(() => expect(button).toHaveFocus())
  })

  it("closes the menu on a section link and leaves the focus off the button", async () => {
    const user = userEvent.setup()
    render(<MarketingHeader />)
    const button = screen.getByRole("button", { name: "Open menu" })
    await user.click(button)
    await user.click(within(screen.getByRole("dialog")).getByRole("link", { name: "How it works" }))

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    // Radix gives the focus back in a timeout.
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(button).not.toHaveFocus()
  })
})
