/** Searches the workspace's documents by keywords and by meaning, then reranks the results. */

import { getApiClient } from "@/lib/auth/api-client"

export interface SearchResult {
  chunk_id: string
  document_id: string
  document_title: string | null
  content: string
  score: number
  chunk_index: number
  metadata: Record<string, unknown>
}

export interface SearchResponse {
  results: SearchResult[]
  query: string
}

/** The API takes 1 to 2048 characters. */
export function searchKnowledge(query: string, signal?: AbortSignal) {
  return getApiClient().post<SearchResponse>("/api/v1/search", { query, limit: 10 }, { signal })
}
