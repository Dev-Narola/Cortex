"use client"

import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { isInFlight } from "@/lib/documents/status"
import {
  type DocumentQuery,
  deleteDocument,
  getDocument,
  getDocuments,
  importDocumentFromUrl,
  reprocessDocument,
  uploadDocument,
} from "@/services/documents"

export { useIngestionStatus } from "./useIngestionStatus"

// `useIngestionStatus` updates these entries: a list has an object as its second key, one document an id.

export const useDocuments = (query: DocumentQuery) =>
  useQuery({
    queryKey: ["documents", query],
    queryFn: ({ signal }) => getDocuments(query, signal),
  })

/** Off while none is selected. The drawer also opens on pages without the status socket. */
export const useDocument = (id: string | null) =>
  useQuery({
    queryKey: ["documents", id],
    queryFn: id ? ({ signal }) => getDocument(id, signal) : skipToken,
    refetchInterval: ({ state }) => (state.data && isInFlight(state.data.status) ? 5_000 : false),
  })

/** Pending until the lists show the change. */
function useDocumentChange<Input, Result>(change: (input: Input) => Promise<Result>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: change,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["documents"] }),
  })
}

export const useUploadDocument = () => useDocumentChange(uploadDocument)
export const useImportDocumentUrl = () => useDocumentChange(importDocumentFromUrl)
export const useDeleteDocument = () => useDocumentChange(deleteDocument)
export const useReprocessDocument = () => useDocumentChange(reprocessDocument)
