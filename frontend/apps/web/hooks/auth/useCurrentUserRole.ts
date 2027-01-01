/** The role of the signed-in user. Use it only to hide actions: the API checks the role itself. */

"use client"

import { useAuthStore } from "@/lib/auth/store"
import type { AuthRole } from "@/lib/auth/store"

export function useCurrentUserRole(): AuthRole | null {
  return useAuthStore((s) => s.user?.role ?? null)
}
