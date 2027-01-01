import { z } from "zod"

/** Everything but owner: an owner is made later, from the team table. */
export const INVITABLE_ROLES = ["admin", "member", "viewer"] as const

export const inviteMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, { message: "Email is required" })
    .email({ message: "Enter a valid email address" }),
  role: z.enum(INVITABLE_ROLES, {
    errorMap: () => ({ message: "Choose a role for the new member" }),
  }),
})

export type InviteMemberFormValues = z.infer<typeof inviteMemberSchema>
