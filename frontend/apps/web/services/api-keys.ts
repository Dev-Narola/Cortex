/** The workspace's API keys: a hand-written mirror of `/api/v1/api-keys`. */

import { getApiClient } from "@/lib/auth/api-client"

export interface ApiKey {
  id: string
  tenant_id: string
  name: string
  scopes: ReadonlyArray<string>
  /** Null when the key was never used. */
  last_used_at: string | null
  /** Null while the key works. */
  revoked_at: string | null
  created_at: string
}

export interface ApiKeyCreated extends ApiKey {
  /** The key itself. The server keeps only a hash, so it cannot be shown again. */
  raw_key: string
}

/** The keys that work, at most 100. The API answers 403 to viewers. */
export function listApiKeys(signal?: AbortSignal) {
  return getApiClient().get<ApiKey[]>("/api/v1/api-keys", { signal })
}

/** Owners and admins only. No other answer contains `raw_key`, so never store or log it. */
export function createApiKey(key: { name: string; scopes: string[] }) {
  return getApiClient().post<ApiKeyCreated>("/api/v1/api-keys", key)
}

/** Owners and admins only. To revoke a key twice is not an error. */
export function revokeApiKey(id: string) {
  return getApiClient().delete<ApiKey>(`/api/v1/api-keys/${encodeURIComponent(id)}`)
}
