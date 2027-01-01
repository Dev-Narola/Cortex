import type { TeamMemberRole } from "@/services/team"

/** What each role may do; the backend decides, see Docs/security.md. */
export const ROLES: Record<TeamMemberRole, { label: string; rights: string }> = {
  viewer: { label: "Viewer", rights: "Can read documents, search and chat." },
  member: {
    label: "Member",
    rights: "A viewer who can also add and delete documents and run agents.",
  },
  admin: {
    label: "Admin",
    rights: "A member who can also manage people and API keys and read the audit log.",
  },
  owner: { label: "Owner", rights: "An admin who can also make people admin or owner." },
}
