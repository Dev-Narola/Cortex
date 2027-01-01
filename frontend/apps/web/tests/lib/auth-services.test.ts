/** The login and register services: the request they send and the errors they pass on. */

import { ApiError } from "@cortex/api-client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { login, register } from "@/services/auth"

const postMock = vi.fn()
const getMock = vi.fn()

vi.mock("@/lib/auth/api-client", () => ({
  getApiClient: () => ({
    post: postMock,
    get: getMock,
  }),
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
  tenant: {
    id: "tenant-1",
    slug: "acme",
    name: "Acme",
  },
}

const registerResponse = {
  access_token: "jwt-2",
  refresh_token: "rt-2",
  token_type: "Bearer",
  expires_in: 3600,
  user: {
    id: "user-2",
    email: "new@cortex.dev",
    role: "owner",
    tenant_id: "tenant-2",
  },
  tenant: {
    id: "tenant-2",
    slug: "new",
    name: "New",
  },
}

describe("auth services", () => {
  beforeEach(() => {
    postMock.mockReset()
    getMock.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe("login", () => {
    it("returns the parsed response on success", async () => {
      postMock.mockResolvedValueOnce(loginResponse)
      const data = await login({
        tenant_slug: "acme",
        email: "ada@cortex.dev",
        password: "TestPass123",
      })
      expect(data).toEqual(loginResponse)
      expect(postMock).toHaveBeenCalledWith(
        "/api/v1/auth/login",
        expect.objectContaining({ tenant_slug: "acme" }),
      )
    })

    it("propagates a 401 as an ApiError", async () => {
      postMock.mockRejectedValueOnce(new ApiError(401, { message: "Invalid credentials" }))
      await expect(login({ email: "ada@cortex.dev", password: "x" })).rejects.toBeInstanceOf(
        ApiError,
      )
    })

    it("propagates a 5xx as an ApiError", async () => {
      postMock.mockRejectedValueOnce(new ApiError(500, { message: "boom" }))
      await expect(login({ email: "ada@cortex.dev", password: "x" })).rejects.toBeInstanceOf(
        ApiError,
      )
    })
  })

  describe("register", () => {
    it("returns the parsed response on success", async () => {
      postMock.mockResolvedValueOnce(registerResponse)
      const data = await register({
        full_name: "Ada",
        email: "new@cortex.dev",
        password: "TestPass123",
      })
      expect(data).toEqual(registerResponse)
    })

    it("propagates a 409 (duplicate email) as an ApiError", async () => {
      postMock.mockRejectedValueOnce(new ApiError(409, { message: "Email already exists" }))
      await expect(
        register({ full_name: "Ada", email: "x@cortex.dev", password: "TestPass123" }),
      ).rejects.toBeInstanceOf(ApiError)
    })
  })
})
