"use client"

import { useEffect } from "react"

import { refreshSession } from "@/lib/auth/api-client"
import { useAuthStore } from "@/lib/auth/store"

/**
 * After a reload: get a new access token if the saved one has expired.
 * If the server cannot be reached the tokens stay, and the next request tries again.
 */
export function useSessionRestore(): { isRestoring: boolean } {
  const hydrated = useAuthStore((s) => s.hydrated)
  const isRestoring = useAuthStore((s) => s.isRestoring)

  useEffect(() => {
    if (!hydrated) return
    const store = useAuthStore.getState()
    if (store.restored || store.isRestoring) return
    if (store.isAuthenticated() || !store.refreshToken) {
      useAuthStore.setState({ restored: true })
      return
    }
    useAuthStore.setState({ isRestoring: true })
    void refreshSession().finally(() => {
      useAuthStore.setState({ isRestoring: false, restored: true })
    })
  }, [hydrated])

  return { isRestoring }
}
