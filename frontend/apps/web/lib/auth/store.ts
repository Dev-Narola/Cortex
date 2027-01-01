/**
 * Auth store: who is signed in, their workspace and their tokens.
 *
 * Kept in sessionStorage, so a reload keeps the session and closing the tab ends it.
 * HTTP calls live in `services/auth` and `lib/auth/api-client.ts`; the one exception is
 * `logout()`, which revokes the refresh token.
 */

"use client"

import { publicEnv } from "@cortex/config"
import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

export const AUTH_HINT_COOKIE = "cortex_auth_hint"

/**
 * The middleware cannot read sessionStorage, so a cookie tells it that a session exists.
 * It is only a hint to skip a redirect. The API checks the token on every request.
 */
function setAuthHintCookie(): void {
  if (typeof document === "undefined") return
  document.cookie = `${AUTH_HINT_COOKIE}=1; Path=/; Max-Age=${60 * 60 * 24}; SameSite=Lax`
}

export function clearAuthHintCookie(): void {
  if (typeof document === "undefined") return
  document.cookie = `${AUTH_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
}

export type AuthRole = "owner" | "admin" | "member" | "viewer"

/** The signed-in workspace. */
export interface AuthTenant {
  id: string
  slug: string
  name: string
}

export interface AuthUser {
  id: string
  email: string
  role: AuthRole
  tenantId: string
}

export interface AuthSession {
  accessToken: string
  refreshToken: string
  expiresIn: number
  user: AuthUser
  tenant: AuthTenant
}

interface AuthState {
  accessToken: string | null
  refreshToken: string | null
  user: AuthUser | null
  tenant: AuthTenant | null
  /** Epoch ms when the access token expires. */
  expiresAt: number | null
  /** True once the session was read from sessionStorage. */
  hydrated: boolean
  /** True once the app has tried to refresh an expired session, or did not need to. */
  restored: boolean
  /** True during that refresh. */
  isRestoring: boolean

  /** True while the access token is still valid. */
  isAuthenticated: () => boolean

  /** Also after a token refresh, which can bring a new role. */
  login: (session: AuthSession) => void
  logout: () => void
  /** Set the auth-hint cookie again after another tab removed it. */
  restore: () => void
  /** Forget the session without telling the backend. */
  clear: () => void
  markHydrated: () => void
}

const SIGNED_OUT = {
  accessToken: null,
  refreshToken: null,
  user: null,
  tenant: null,
  expiresAt: null,
  isRestoring: false,
}

function computeExpiresAt(expiresIn: number): number {
  return Date.now() + Math.max(0, expiresIn) * 1000
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      ...SIGNED_OUT,
      hydrated: false,
      restored: false,

      isAuthenticated: () => {
        const { accessToken, expiresAt } = get()
        if (!accessToken) return false
        return expiresAt === null || expiresAt > Date.now()
      },

      login: (session) => {
        setAuthHintCookie()
        set({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
          user: session.user,
          tenant: session.tenant,
          expiresAt: computeExpiresAt(session.expiresIn),
          restored: true,
          isRestoring: false,
        })
      },

      logout: () => {
        const { refreshToken } = get()
        clearAuthHintCookie()
        set({ ...SIGNED_OUT, restored: true })
        if (!refreshToken) return
        // Best effort: the user is already signed out here. `keepalive` lets the
        // request finish although the page is left right after.
        fetch(`${publicEnv.NEXT_PUBLIC_API_URL}/api/v1/auth/logout`, {
          method: "POST",
          keepalive: true,
          credentials: "omit",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refreshToken }),
        }).catch(() => undefined)
      },

      restore: () => {
        if (get().accessToken) setAuthHintCookie()
      },

      clear: () => {
        clearAuthHintCookie()
        set({ ...SIGNED_OUT, restored: false })
      },

      markHydrated: () => set({ hydrated: true }),
    }),
    {
      name: "cortex.auth",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        user: state.user,
        tenant: state.tenant,
        expiresAt: state.expiresAt,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) state.markHydrated()
      },
    },
  ),
)
