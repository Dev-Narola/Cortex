/** LoginForm: email and password, and the choice of a workspace by name after a 409. */

import { ApiError } from "@cortex/api-client"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const pushMock = vi.fn()
const replaceMock = vi.fn()

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
  useSearchParams: () => new URLSearchParams(),
}))

import { LoginForm } from "@/components/auth"
import { useAuthStore } from "@/lib/auth/store"

const postMock = vi.fn()

vi.mock("@/lib/auth/api-client", () => ({
  getApiClient: () => ({ post: postMock }),
}))

const loginResponse = {
  access_token: "jwt-1",
  refresh_token: "rt-1",
  token_type: "Bearer",
  expires_in: 3600,
  user: {
    id: "user-1",
    email: "ada@cortex.dev",
    role: "owner",
    tenant_id: "tenant-1",
  },
  tenant: { id: "tenant-1", slug: "acme", name: "Acme" },
}

describe("LoginForm", () => {
  beforeEach(() => {
    postMock.mockReset()
    pushMock.mockReset()
    useAuthStore.getState().clear()
  })

  afterEach(() => {
    useAuthStore.getState().clear()
  })

  it("asks only for the email and the password", () => {
    render(<LoginForm />)
    expect(screen.queryByLabelText(/workspace/i)).not.toBeInTheDocument()
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument()
  })

  it("rejects empty fields with field-level errors", async () => {
    const user = userEvent.setup()
    render(<LoginForm />)
    await user.click(screen.getByRole("button", { name: /sign in/i }))
    expect(await screen.findByText(/email is required/i)).toBeInTheDocument()
    expect(postMock).not.toHaveBeenCalled()
  })

  it("rejects an invalid email with a field-level error", async () => {
    const user = userEvent.setup()
    render(<LoginForm />)
    await user.type(screen.getByLabelText(/email/i), "not-an-email")
    await user.type(screen.getByLabelText(/password/i), "x")
    await user.click(screen.getByRole("button", { name: /sign in/i }))
    expect(await screen.findByText(/enter a valid email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/email/i)).toHaveAttribute("aria-describedby", "email-error")
    expect(screen.getByLabelText(/email/i)).toBeInvalid()
    expect(postMock).not.toHaveBeenCalled()
  })

  it("calls POST /auth/login on a valid submit and stores the session", async () => {
    postMock.mockResolvedValueOnce(loginResponse)
    const user = userEvent.setup()
    render(<LoginForm />)
    await user.type(screen.getByLabelText(/email/i), "ada@cortex.dev")
    await user.type(screen.getByLabelText(/password/i), "TestPass123")
    await user.click(screen.getByRole("button", { name: /sign in/i }))

    await waitFor(() => expect(postMock).toHaveBeenCalled())
    expect(postMock).toHaveBeenCalledWith("/api/v1/auth/login", {
      email: "ada@cortex.dev",
      password: "TestPass123",
    })
    await waitFor(() => {
      expect(useAuthStore.getState().accessToken).toBe("jwt-1")
    })
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/app/dashboard"))
  })

  it("on 401, does not say which field was wrong", async () => {
    postMock.mockRejectedValueOnce(new ApiError(401, { message: "Invalid credentials" }))
    const user = userEvent.setup()
    render(<LoginForm />)
    await user.type(screen.getByLabelText(/email/i), "ada@cortex.dev")
    await user.type(screen.getByLabelText(/password/i), "wrong")
    await user.click(screen.getByRole("button", { name: /sign in/i }))
    expect(await screen.findByText(/wrong email or password/i)).toBeInTheDocument()
  })

  it("on 409, lets the user pick a workspace by name and sends its slug", async () => {
    postMock
      .mockRejectedValueOnce(
        new ApiError(409, {
          code: "WORKSPACE_REQUIRED",
          message: "Choose a workspace.",
          data: {
            workspaces: [
              { slug: "acme-1a2b3c", name: "Acme" },
              { slug: "beta-4d5e6f", name: "Beta" },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(loginResponse)
    const user = userEvent.setup()
    render(<LoginForm />)
    await user.type(screen.getByLabelText(/email/i), "ada@cortex.dev")
    await user.type(screen.getByLabelText(/password/i), "TestPass123")
    await user.click(screen.getByRole("button", { name: /sign in/i }))

    expect(await screen.findByRole("group", { name: /choose one/i })).toHaveFocus()
    expect(screen.queryByText(/acme-1a2b3c/)).not.toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Beta" }))

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/app/dashboard"))
    expect(postMock).toHaveBeenLastCalledWith("/api/v1/auth/login", {
      email: "ada@cortex.dev",
      password: "TestPass123",
      tenant_slug: "beta-4d5e6f",
    })
  })

  it("on 5xx, surfaces the server-error message", async () => {
    postMock.mockRejectedValueOnce(new ApiError(500, { message: "boom" }))
    const user = userEvent.setup()
    render(<LoginForm />)
    await user.type(screen.getByLabelText(/email/i), "ada@cortex.dev")
    await user.type(screen.getByLabelText(/password/i), "x")
    await user.click(screen.getByRole("button", { name: /sign in/i }))
    expect(await screen.findByText(/server hit an error/i)).toBeInTheDocument()
  })
})
