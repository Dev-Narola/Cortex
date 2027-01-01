import { getApiClient } from "@/lib/auth/api-client"

import type { TokenResponse } from "@/lib/auth/session"

export interface RegisterRequest {
  full_name: string
  email: string
  password: string
}

/** Create an account. The backend creates and names a workspace for it. */
export function register(input: RegisterRequest): Promise<TokenResponse> {
  return getApiClient().post<TokenResponse>("/api/v1/auth/register", input)
}
