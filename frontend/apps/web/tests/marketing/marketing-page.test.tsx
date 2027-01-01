import { existsSync } from "node:fs"

import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

let cookie: { value: string } | undefined
vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({ get: (name: string) => (name === "cortex_auth_hint" ? cookie : undefined) }),
}))
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`)
  },
}))

import LandingPage from "@/app/(marketing)/page"

describe("the website", () => {
  beforeEach(() => {
    cookie = undefined
  })

  it("sends signed-in people to the app", async () => {
    cookie = { value: "1" }
    await expect(LandingPage()).rejects.toThrow("redirect:/app/dashboard")
  })

  it("has one page title, and the header and footer stand outside main", async () => {
    render(await LandingPage())
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/ask your documents/i)
    const main = screen.getByRole("main")
    expect(main).toHaveAttribute("id", "main")
    expect(main).not.toContainElement(screen.getByTestId("marketing-header"))
    expect(main).not.toContainElement(screen.getByTestId("marketing-footer"))
  })

  it("links only to places that exist", async () => {
    const { container } = render(await LandingPage())
    const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "")
    expect(links).toContain("#example")
    for (const href of links) {
      const exists = href.startsWith("#")
        ? container.querySelector(href)
        : existsSync(`app/(marketing)${href === "/" ? "" : href}/page.tsx`)
      expect(exists, href).toBeTruthy()
    }
  })

  it("offers to create a workspace at the top and at the end", async () => {
    render(await LandingPage())
    const links = screen.getAllByRole("link", { name: "Create a workspace" })
    expect(links).toHaveLength(3)
    for (const l of links) expect(l).toHaveAttribute("href", "/register")
  })

  it("says what it cannot do", async () => {
    render(await LandingPage())
    expect(screen.getByText("No OCR.")).toBeInTheDocument()
    expect(screen.getByText("One server.")).toBeInTheDocument()
  })
})
