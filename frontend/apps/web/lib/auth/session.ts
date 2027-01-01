import type { AuthRole, AuthSession, AuthTenant } from "./store"

/** Response of login, register, accept-invite and refresh. */
export interface TokenResponse {
  access_token: string
  refresh_token: string
  token_type: string
  expires_in: number
  user: {
    id: string
    email: string
    role: AuthRole
    tenant_id: string
  }
  tenant: AuthTenant
}

export function toSession(data: TokenResponse): AuthSession {
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
    user: {
      id: data.user.id,
      email: data.user.email,
      role: data.user.role,
      tenantId: data.user.tenant_id,
    },
    tenant: { id: data.tenant.id, slug: data.tenant.slug, name: data.tenant.name },
  }
}
