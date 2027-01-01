"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
  type UpdateMemberRequest,
  inviteMember,
  listTeamMembers,
  updateMember,
} from "@/services/team"

const MEMBERS = ["team", "members"]

/** The API answers 403 to members and viewers. */
export function useTeamMembers(enabled: boolean) {
  return useQuery({
    queryKey: MEMBERS,
    queryFn: ({ signal }) => listTeamMembers(signal),
    enabled,
  })
}

export function useUpdateMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...change }: { id: string } & UpdateMemberRequest) =>
      updateMember(id, change),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MEMBERS }),
  })
}

/** The list stays as it is: the person joins only when they open the link. */
export const useInviteMember = () => useMutation({ mutationFn: inviteMember })
