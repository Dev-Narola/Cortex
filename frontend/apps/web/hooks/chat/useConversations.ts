/** The conversations in the query cache: read, create, rename and delete. */

"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  renameConversation,
} from "@/services/conversations"
import type { Conversation, ConversationListResponse } from "@/types/conversation"

import { conversationsKeys } from "./conversationKeys"

export const useConversation = (id: string) =>
  useQuery({
    queryKey: conversationsKeys.detail(id),
    queryFn: ({ signal }) => getConversation(id, signal),
  })

export const useConversations = (limit: number) =>
  useQuery({
    queryKey: conversationsKeys.list(limit),
    queryFn: ({ signal }) => listConversations(limit, signal),
    // Keep the rows on screen while "Load more" fetches the longer list.
    placeholderData: keepPreviousData,
  })

export function useCreateConversation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createConversation,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: conversationsKeys.lists }),
  })
}

/** Changes every cached list at once. `restore` puts the old lists back. */
function useListEditor() {
  const queryClient = useQueryClient()
  const lists = { queryKey: conversationsKeys.lists }
  const edit = (change: (list: ConversationListResponse) => ConversationListResponse) =>
    queryClient.setQueriesData<ConversationListResponse>(lists, (list) => list && change(list))
  return {
    queryClient,
    edit,
    async editWithUndo(change: Parameters<typeof edit>[0]) {
      // A refetch that is still running would bring the old rows back.
      await queryClient.cancelQueries(lists)
      const before = queryClient.getQueriesData<ConversationListResponse>(lists)
      edit(change)
      return () => {
        for (const [key, data] of before) queryClient.setQueryData(key, data)
      }
    },
  }
}

const withRow =
  (id: string, change: Partial<Conversation>) =>
  (list: ConversationListResponse): ConversationListResponse => ({
    ...list,
    items: list.items.map((c) => (c.id === id ? { ...c, ...change } : c)),
  })

/** Shows the new title at once, and the old one again if the server refuses. */
export function useRenameConversation() {
  const { queryClient, edit, editWithUndo } = useListEditor()
  return useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => renameConversation(id, title),
    onMutate: ({ id, title }) => editWithUndo(withRow(id, { title })),
    onError: (_error, _input, undo) => undo?.(),
    onSuccess: (updated) => {
      edit(withRow(updated.id, updated))
      // The page of the open conversation reads its title from here.
      queryClient.setQueryData<Conversation>(
        conversationsKeys.detail(updated.id),
        (open) => open && { ...open, ...updated },
      )
    },
  })
}

/** Takes the row out of the list at once, and puts it back if the server refuses. */
export function useDeleteConversation() {
  const { queryClient, editWithUndo } = useListEditor()
  return useMutation({
    mutationFn: deleteConversation,
    onMutate: (id) =>
      editWithUndo((list) => ({
        ...list,
        items: list.items.filter((c) => c.id !== id),
        total: Math.max(0, list.total - 1),
      })),
    onError: (_error, _id, undo) => undo?.(),
    onSuccess: (_void, id) => queryClient.removeQueries({ queryKey: conversationsKeys.detail(id) }),
  })
}
