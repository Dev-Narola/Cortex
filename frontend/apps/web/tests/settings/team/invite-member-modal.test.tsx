/** The dialog that invites a person: the form, then the link. */

import { ApiError } from "@cortex/api-client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { InviteMemberModal } from "@/components/settings/team/invite-member-modal"

const postMock = vi.fn()

vi.mock("@/lib/auth/api-client", () => ({
  getApiClient: () => ({ get: vi.fn(), post: postMock }),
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

function Harness({ onOpenChange = () => {} }: { onOpenChange?: (open: boolean) => void }) {
  return <InviteMemberModal open onOpenChange={onOpenChange} />
}

beforeEach(() => {
  postMock.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("InviteMemberModal", () => {
  it("renders the modal when open=true", () => {
    render(<Harness />, { wrapper: makeWrapper() })
    expect(screen.getByTestId("invite-member-modal")).toBeInTheDocument()
    expect(screen.getByTestId("invite-email-input")).toBeInTheDocument()
  })

  it("shows an inline error when the email is empty", async () => {
    render(<Harness />, { wrapper: makeWrapper() })
    fireEvent.click(screen.getByTestId("invite-submit"))
    expect(
      await screen.findByTestId("invite-email-error", {}, { timeout: 2000 }),
    ).toHaveTextContent(/required/i)
    expect(postMock).not.toHaveBeenCalled()
  })

  it("shows an inline error when the email is malformed", async () => {
    const user = userEvent.setup()
    render(<Harness />, { wrapper: makeWrapper() })
    const input = screen.getByTestId("invite-email-input")
    await user.type(input, "not-an-email")
    fireEvent.click(screen.getByTestId("invite-submit"))
    expect(
      await screen.findByTestId("invite-email-error", {}, { timeout: 2000 }),
    ).toHaveTextContent(/valid email/i)
    expect(postMock).not.toHaveBeenCalled()
  })

  it("calls POST /users/invite with the email + role", async () => {
    const user = userEvent.setup()
    postMock.mockResolvedValueOnce({
      email: "teammate@example.com",
      role: "member",
      invite_token: "tok_abc123456789",
      expires_in: 172800,
    })
    render(<Harness />, { wrapper: makeWrapper() })
    await user.type(screen.getByTestId("invite-email-input"), "teammate@example.com")
    fireEvent.click(screen.getByTestId("invite-submit"))
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith("/api/v1/users/invite", {
        email: "teammate@example.com",
        role: "member",
      })
    })
  })

  it("shows a shareable accept link with the real expiry, then closes on Done", async () => {
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    postMock.mockResolvedValueOnce({
      email: "teammate@example.com",
      role: "member",
      invite_token: "tok_abc123456789",
      expires_in: 172800,
    })
    render(<Harness onOpenChange={onOpenChange} />, { wrapper: makeWrapper() })
    await user.type(screen.getByTestId("invite-email-input"), "teammate@example.com")
    fireEvent.click(screen.getByTestId("invite-submit"))
    expect(await screen.findByRole("group", { name: "Invitation link" })).toHaveTextContent(
      `${window.location.origin}/accept-invite?token=tok_abc123456789`,
    )
    expect(screen.getByTestId("invite-link")).toHaveTextContent(/expires in 48 hours/i)
    expect(onOpenChange).not.toHaveBeenCalled()
    await user.click(screen.getByRole("button", { name: "Done" }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("binds 409 to the email field as an inline error", async () => {
    const user = userEvent.setup()
    postMock.mockRejectedValueOnce(new ApiError(409, { message: "Already a member" }))
    render(<Harness />, { wrapper: makeWrapper() })
    await user.type(screen.getByTestId("invite-email-input"), "taken@example.com")
    fireEvent.click(screen.getByTestId("invite-submit"))
    expect(
      await screen.findByTestId("invite-email-error", {}, { timeout: 2000 }),
    ).toHaveTextContent(/already a member/i)
  })

  it("shows 'Creating…' + disables the submit while in flight", async () => {
    const user = userEvent.setup()
    postMock.mockImplementationOnce(() => new Promise(() => {}))
    render(<Harness />, { wrapper: makeWrapper() })
    await user.type(screen.getByTestId("invite-email-input"), "teammate@example.com")
    fireEvent.click(screen.getByTestId("invite-submit"))
    await waitFor(() => {
      expect(screen.getByTestId("invite-submit")).toHaveTextContent(/Creating/i)
    })
    expect(screen.getByTestId("invite-submit")).toBeDisabled()
  })

  it("preserves the form values on a recoverable 4xx error", async () => {
    const user = userEvent.setup()
    postMock.mockRejectedValueOnce(new ApiError(422, { message: "Invalid email" }))
    render(<Harness />, { wrapper: makeWrapper() })
    const input = screen.getByTestId("invite-email-input") as HTMLInputElement
    await user.type(input, "bad@")
    fireEvent.click(screen.getByTestId("invite-submit"))
    await screen.findByTestId("invite-email-error", {}, { timeout: 2000 })
    expect(input.value).toBe("bad@")
  })
})
