/** The query defaults of the app. A new client each time, because server requests must not share a cache. */

import { QueryClient } from "@tanstack/react-query"

import { ApiError } from "@cortex/api-client"

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 30 * 60_000,
        // A second try does not change a 4xx answer.
        retry: (failures, error) =>
          failures < 2 && !(error instanceof ApiError && error.status < 500),
        refetchOnWindowFocus: false,
      },
      // A change that is sent twice could happen twice.
      mutations: { retry: 0 },
    },
  })
}
