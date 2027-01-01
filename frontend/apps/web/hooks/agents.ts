"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { createAgent, deleteAgent, executeAgent, getAgentRun, listAgents } from "@/services/agents"

const LIST = ["agents", "list"]

export const useAgents = () =>
  useQuery({ queryKey: LIST, queryFn: ({ signal }) => listAgents(signal) })

/** The API returns the id of a run only when it has ended, so the answer never changes. */
export const useAgentRun = (id: string) =>
  useQuery({
    queryKey: ["agents", "run", id],
    queryFn: ({ signal }) => getAgentRun(id, signal),
    staleTime: Number.POSITIVE_INFINITY,
  })

export function useCreateAgent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createAgent,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: LIST }),
  })
}

export function useDeleteAgent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteAgent,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: LIST }),
  })
}

export const useExecuteAgent = () =>
  useMutation({
    mutationFn: ({ id, message }: { id: string; message: string }) => executeAgent(id, message),
  })
