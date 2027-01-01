import { getApiClient } from "@/lib/auth/api-client"

export interface CurrentTenant {
  id: string
  name: string
  slug: string
  plan: "free" | "pro" | "enterprise"
  is_active: boolean
  created_at: string
}

/** The workspace of the signed-in user. */
export function getCurrentTenant(signal?: AbortSignal) {
  return getApiClient().get<CurrentTenant>("/api/v1/tenants/me", { signal })
}
