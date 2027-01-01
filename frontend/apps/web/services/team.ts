/** The people of the workspace: `/api/v1/users`. Owners and admins only. */

import { getApiClient } from "@/lib/auth/api-client"

export type TeamMemberRole = "owner" | "admin" | "member" | "viewer"

/** The invite form does not offer `owner`. */
export type InvitableRole = Exclude<TeamMemberRole, "owner">

export interface TeamMember {
  id: string
  email: string
  full_name?: string | null
  role: TeamMemberRole
  is_active?: boolean
  created_at: string
  last_login?: string | null
}

export interface InviteMemberRequest {
  email: string
  role: InvitableRole
}

/** The inviter shares `/accept-invite?token=<invite_token>`, valid for `expires_in` seconds. */
export interface InviteMemberResponse {
  email: string
  role: TeamMemberRole
  invite_token: string
  expires_in: number
}

export interface UpdateMemberRequest {
  role?: TeamMemberRole
  is_active?: boolean
}

export interface PasswordResetLink {
  reset_token: string
  /** Seconds until the token expires. */
  expires_in: number
}

/** Everybody, without pages. */
export function listTeamMembers(signal?: AbortSignal) {
  return getApiClient().get<TeamMember[]>("/api/v1/users", { signal })
}

/** No email is sent: only this answer has the token for the invite link. */
export function inviteMember(invite: InviteMemberRequest) {
  return getApiClient().post<InviteMemberResponse>("/api/v1/users/invite", invite)
}

export function updateMember(id: string, change: UpdateMemberRequest) {
  return getApiClient().patch<TeamMember>(`/api/v1/users/${encodeURIComponent(id)}`, change)
}

/** The token is shown once. */
export function issuePasswordReset(userId: string) {
  return getApiClient().post<PasswordResetLink>(
    `/api/v1/users/${encodeURIComponent(userId)}/password-reset`,
  )
}
