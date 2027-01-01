"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { createApiKey, listApiKeys, revokeApiKey } from "@/services/api-keys"

const KEYS = ["api-keys"]

export const useApiKeys = () =>
  useQuery({ queryKey: KEYS, queryFn: ({ signal }) => listApiKeys(signal) })

/** The raw key is only in this answer, so it stays out of the query cache. */
export function useCreateApiKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createApiKey,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: KEYS }),
  })
}

export function useRevokeApiKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: revokeApiKey,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: KEYS }),
  })
}
