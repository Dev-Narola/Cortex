/** Invites a person: email and role first, then the link to send them. */

"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@cortex/ui"

import { Field } from "@/components/auth/Field"
import { useCurrentUserRole } from "@/hooks/auth/useCurrentUserRole"
import { useInviteMember } from "@/hooks/team"
import { toFrontendError } from "@/lib/http/errors"
import type { InviteMemberResponse } from "@/services/team"

import {
  INVITABLE_ROLES,
  type InviteMemberFormValues,
  inviteMemberSchema,
} from "./invite-member-schema"
import { OneTimeLink } from "./one-time-link"
import { ROLES } from "./roles"

export interface InviteMemberModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function InviteMemberModal({ open, onOpenChange }: InviteMemberModalProps) {
  const invite = useInviteMember()
  const [created, setCreated] = useState<InviteMemberResponse | null>(null)
  // Only an owner can make someone an admin.
  const isOwner = useCurrentUserRole() === "owner"
  const roles = INVITABLE_ROLES.filter((r) => isOwner || r !== "admin")

  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<InviteMemberFormValues>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: { email: "", role: "member" },
  })

  useEffect(() => {
    if (open) {
      reset({ email: "", role: "member" })
      setCreated(null)
    }
  }, [open, reset])

  const role = watch("role")

  async function onSubmit(values: InviteMemberFormValues) {
    try {
      setCreated(await invite.mutateAsync({ email: values.email, role: values.role }))
    } catch (err) {
      const fe = toFrontendError(err)
      if (fe.status === 409) {
        setError("email", { message: "That email is already a member of this workspace." })
      } else if (fe.status === 422) {
        setError("email", { message: fe.message })
      } else {
        toast({
          title: "Couldn't create the invitation",
          description: fe.message,
          variant: "destructive",
        })
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="invite-member-modal">
        <DialogHeader>
          <DialogTitle>{created ? "Send this link" : "Invite a teammate"}</DialogTitle>
          <DialogDescription>
            {created ? (
              <>
                Whoever opens it joins as{" "}
                <span className="font-medium text-foreground [overflow-wrap:anywhere]">
                  {created.email}
                </span>
                , with the role {ROLES[created.role].label}.
              </>
            ) : (
              "You get a link to send them."
            )}
          </DialogDescription>
        </DialogHeader>

        {created ? (
          <div className="space-y-6" data-testid="invite-link">
            <OneTimeLink
              label="Invitation link"
              path={`/accept-invite?token=${encodeURIComponent(created.invite_token)}`}
              expiresIn={created.expires_in}
            />
            <DialogFooter>
              <Button type="button" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="space-y-5"
            noValidate
            data-testid="invite-member-form"
          >
            <Field
              id="invite-email"
              label="Email"
              type="email"
              autoComplete="off"
              data-testid="invite-email-input"
              error={errors.email?.message}
              {...register("email")}
            />

            <div className="space-y-1.5">
              <Label htmlFor="invite-role">Role</Label>
              <Select
                value={role}
                onValueChange={(value) =>
                  setValue("role", value as InviteMemberFormValues["role"], {
                    shouldValidate: true,
                  })
                }
              >
                <SelectTrigger
                  id="invite-role"
                  aria-describedby="invite-role-hint"
                  data-testid="invite-role-trigger"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLES[r].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p id="invite-role-hint" className="text-xs text-muted-foreground">
                {ROLES[role].rights}
              </p>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
                data-testid="invite-cancel"
              >
                Cancel
              </Button>
              <Button type="submit" loading={isSubmitting} data-testid="invite-submit">
                {isSubmitting ? "Creating link…" : "Create link"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
