/**
 * `POST /api/v1/auth/accept-invite`: redeem an invite token. Creates the account in the
 * inviting workspace and returns a session (same shape as login).
 */

import { getApiClient } from "@/lib/auth/api-client"

import type { TokenResponse } from "@/lib/auth/session"

export interface AcceptInviteRequest {
  token: string
  password: string
  full_name?: string
}

export function acceptInvite(input: AcceptInviteRequest): Promise<TokenResponse> {
  return getApiClient().post<TokenResponse>("/api/v1/auth/accept-invite", input)
}
