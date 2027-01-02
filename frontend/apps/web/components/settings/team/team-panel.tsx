/** The people of the workspace, and beside them what each role may do. */

"use client"

import { useState } from "react"

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  PageHeader,
  Section,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
} from "@cortex/ui"

import { useTeamMembers, useUpdateMember } from "@/hooks/team"
import { useAuthStore } from "@/lib/auth/store"
import { toFrontendError } from "@/lib/http/errors"
import {
  type PasswordResetLink,
  type TeamMember,
  type TeamMemberRole,
  issuePasswordReset,
} from "@/services/team"

import { LoadError, RowsSkeleton } from "../load-states"
import { InviteMemberModal } from "./invite-member-modal"
import { OneTimeLink } from "./one-time-link"
import { ROLES } from "./roles"

const ALL_ROLES = Object.keys(ROLES) as TeamMemberRole[]

export function TeamPanel() {
  const role = useAuthStore((s) => s.user?.role)
  const mayManage = role === "owner" || role === "admin"
  const { data, isLoading, isLoadingError, error, refetch } = useTeamMembers(mayManage)
  const [inviteOpen, setInviteOpen] = useState(false)

  return (
    <div data-testid="team-panel" className="space-y-6">
      <PageHeader
        title="Team"
        description="Everyone here sees the same documents. Conversations stay private to each person."
        actions={
          mayManage ? (
            <Button onClick={() => setInviteOpen(true)} data-testid="team-invite-button">
              Invite a teammate
            </Button>
          ) : undefined
        }
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="@container min-w-0 space-y-5">
          {!mayManage ? (
            <EmptyState
              icon="Lock"
              title="You can't see the team"
              description="Only owners and admins can see and manage people. Ask one of them to invite a teammate."
              data-testid="team-panel-restricted"
            />
          ) : isLoadingError ? (
            <LoadError what="the team" error={error} onRetry={refetch} />
          ) : isLoading || !data ? (
            <RowsSkeleton what="the team" data-testid="team-panel-skeleton" />
          ) : (
            <>
              {data.length > 0 ? (
                <div className="glass rounded-2xl px-5 py-3 sm:px-6">
                  <MemberTable members={data} />
                </div>
              ) : null}
              {data.length <= 1 ? (
                <EmptyState
                  icon="Users"
                  title="No teammates yet"
                  description="Invite someone to ask questions about the same documents."
                  actionLabel="Invite a teammate"
                  onAction={() => setInviteOpen(true)}
                  data-testid="team-panel-empty"
                />
              ) : null}
            </>
          )}
        </div>

        <Section title="Roles">
          <dl className="space-y-3 text-sm">
            {ALL_ROLES.map((r) => (
              <div key={r}>
                <dt className="font-medium">{ROLES[r].label}</dt>
                <dd className="text-muted-foreground">{ROLES[r].rights}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>

      <InviteMemberModal open={inviteOpen} onOpenChange={setInviteOpen} />
    </div>
  )
}

function MemberTable({ members }: { members: TeamMember[] }) {
  const me = useAuthStore((s) => s.user)
  const update = useUpdateMember()
  const isOwner = me?.role === "owner"
  const grantable: TeamMemberRole[] = isOwner ? ALL_ROLES : ["viewer", "member"]
  const [resetLink, setResetLink] = useState<(PasswordResetLink & { email: string }) | null>(null)
  const [issuing, setIssuing] = useState<string | null>(null)
  const [deactivating, setDeactivating] = useState<TeamMember | null>(null)

  function mayManage(m: TeamMember): boolean {
    if (!me || m.id === me.id) return false
    if (isOwner) return true
    return me.role === "admin" && (m.role === "member" || m.role === "viewer")
  }

  async function issueReset(m: TeamMember) {
    setIssuing(m.id)
    try {
      setResetLink({ ...(await issuePasswordReset(m.id)), email: m.email })
    } catch (err) {
      toast({
        title: "Couldn't create a reset link",
        description: toFrontendError(err).message,
        variant: "destructive",
      })
    } finally {
      setIssuing(null)
    }
  }

  async function change(m: TeamMember, body: { role?: TeamMemberRole; is_active?: boolean }) {
    try {
      await update.mutateAsync({ id: m.id, ...body })
    } catch (err) {
      toast({
        title: "Couldn't update the member",
        description: toFrontendError(err).message,
        variant: "destructive",
      })
    }
  }

  return (
    <>
      <Table data-testid="team-member-table" className="block @2xl:table">
        <TableHeader className="hidden @2xl:table-header-group">
          <TableRow>
            <TableHead className="pl-0">Person</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>State</TableHead>
            <TableHead className="pr-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="block @2xl:table-row-group">
          {members.map((m) => {
            const inactive = m.is_active === false
            return (
              <TableRow
                key={m.id}
                data-testid={`team-row-${m.id}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-3 @2xl:table-row"
              >
                <TableCell className="p-0 @2xl:w-full @2xl:max-w-0 @2xl:py-3 @2xl:pr-4">
                  <p className="truncate font-medium" title={m.full_name || m.email}>
                    {m.full_name || m.email}
                    {m.id === me?.id ? (
                      <span className="font-normal text-muted-foreground"> (you)</span>
                    ) : null}
                  </p>
                  {m.full_name ? (
                    <p className="truncate text-xs text-muted-foreground" title={m.email}>
                      {m.email}
                    </p>
                  ) : null}
                  {inactive ? (
                    <p className="text-xs text-muted-foreground @2xl:hidden">Deactivated</p>
                  ) : null}
                </TableCell>
                <TableCell className="p-0 @2xl:px-4 @2xl:py-3">
                  {mayManage(m) ? (
                    <Select
                      value={m.role}
                      onValueChange={(role) => void change(m, { role: role as TeamMemberRole })}
                      disabled={update.isPending}
                    >
                      <SelectTrigger
                        className="h-8 w-28 [@media(pointer:coarse)]:h-11"
                        aria-label={`Role for ${m.email}`}
                        data-testid={`team-role-${m.id}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {grantable.map((r) => (
                          <SelectItem key={r} value={r}>
                            {ROLES[r].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <span data-testid={`team-role-${m.id}`}>{ROLES[m.role].label}</span>
                  )}
                </TableCell>
                <TableCell className="hidden @2xl:table-cell">
                  {inactive ? (
                    <Badge>Deactivated</Badge>
                  ) : (
                    <span className="text-muted-foreground">Active</span>
                  )}
                </TableCell>
                <TableCell className="col-span-2 p-0 @2xl:py-3 @2xl:pl-4">
                  {mayManage(m) ? (
                    // Pulled out, so that the first word stands under the name.
                    <div className="-ml-3 flex pt-1 @2xl:ml-0 @2xl:justify-end @2xl:pt-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={issuing === m.id || inactive}
                        onClick={() => void issueReset(m)}
                        data-testid={`team-reset-${m.id}`}
                      >
                        Reset password
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={update.isPending}
                        onClick={() =>
                          inactive ? void change(m, { is_active: true }) : setDeactivating(m)
                        }
                        data-testid={`team-toggle-${m.id}`}
                      >
                        {inactive ? "Reactivate" : "Deactivate"}
                      </Button>
                    </div>
                  ) : null}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>

      <Dialog open={deactivating !== null} onOpenChange={(open) => !open && setDeactivating(null)}>
        {deactivating ? (
          <DialogContent data-testid="deactivate-confirm">
            <DialogHeader>
              <DialogTitle>Deactivate this person?</DialogTitle>
              <DialogDescription>
                <span className="font-medium text-foreground [overflow-wrap:anywhere]">
                  {deactivating.email}
                </span>{" "}
                is signed out and can't sign in until you reactivate the account.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="ghost" onClick={() => setDeactivating(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  setDeactivating(null)
                  void change(deactivating, { is_active: false })
                }}
              >
                Deactivate
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>

      <Dialog open={resetLink !== null} onOpenChange={(open) => !open && setResetLink(null)}>
        {resetLink ? (
          <DialogContent data-testid="reset-link-dialog">
            <DialogHeader>
              <DialogTitle>Password reset link</DialogTitle>
              <DialogDescription>
                Whoever opens it can set a new password for{" "}
                <span className="font-medium text-foreground [overflow-wrap:anywhere]">
                  {resetLink.email}
                </span>
                .
              </DialogDescription>
            </DialogHeader>
            <OneTimeLink
              label="Password reset link"
              path={`/reset-password?token=${encodeURIComponent(resetLink.reset_token)}`}
              expiresIn={resetLink.expires_in}
            />
            <DialogFooter>
              <Button onClick={() => setResetLink(null)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  )
}
