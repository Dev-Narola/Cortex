/** The workspace's documents: `/api/v1/documents`. */

import { getApiClient } from "@/lib/auth/api-client"
import type { DocumentStatus } from "@/lib/documents/status"

export interface Document {
  id: string
  /** File name or page title. */
  title: string
  mime_type: string
  status: DocumentStatus
  created_at: string
}

export interface DocumentList {
  items: Document[]
  total: number
  limit: number
  offset: number
}

export interface DocumentQuery {
  /** 1 to 200. */
  limit: number
  status?: DocumentStatus
}

/** The API answers before it processes the document, with the status `pending`. */
export interface UploadAccepted {
  id: string
  status: DocumentStatus
  message: string
}

const documentPath = (id: string) => `/api/v1/documents/${encodeURIComponent(id)}`

/** Newest first. */
export function getDocuments(query: DocumentQuery, signal?: AbortSignal) {
  return getApiClient().get<DocumentList>("/api/v1/documents", { query: { ...query }, signal })
}

export function getDocument(id: string, signal?: AbortSignal) {
  return getApiClient().get<Document>(documentPath(id), { signal })
}

export function uploadDocument({ file, signal }: { file: File; signal?: AbortSignal }) {
  const form = new FormData()
  form.append("file", file, file.name)
  return getApiClient().post<UploadAccepted>("/api/v1/documents", form, { signal })
}

/** The server downloads the page or file itself, within 10 seconds and the size limit of an upload. */
export function importDocumentFromUrl({ url, signal }: { url: string; signal?: AbortSignal }) {
  return getApiClient().post<UploadAccepted>("/api/v1/documents/url", { url }, { signal })
}

/** Deletes the document and its stored file. */
export function deleteDocument(id: string) {
  return getApiClient().delete<void>(documentPath(id))
}

/** Processes the stored file again. `/reprocess` only accepts indexed documents, `/retry` the others. */
export function reprocessDocument({ id, retry }: { id: string; retry: boolean }) {
  return getApiClient().post<{ message: string }>(
    `${documentPath(id)}/${retry ? "retry" : "reprocess"}`,
  )
}
