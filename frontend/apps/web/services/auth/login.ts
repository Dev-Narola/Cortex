import { getApiClient } from "@/lib/auth/api-client"
import type { TokenResponse } from "@/lib/auth/session"

export interface LoginRequest {
  email: string
  password: string
  /** Only needed after a 409: the same email and password open several workspaces. */
  tenant_slug?: string
}

export function login(input: LoginRequest): Promise<TokenResponse> {
  return getApiClient().post<TokenResponse>("/api/v1/auth/login", input)
}
