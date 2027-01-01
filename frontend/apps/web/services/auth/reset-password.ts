/** Sets a new password with the token from a reset link. An owner or admin makes that link: no email is sent. */

import { getApiClient } from "@/lib/auth/api-client"

export interface ResetPasswordRequest {
  token: string
  password: string
}

export async function resetPassword(input: ResetPasswordRequest): Promise<void> {
  await getApiClient().post("/api/v1/auth/reset-password", input)
}
