/**
 * ProtectedRoute: client-side route gate. The middleware does a first redirect from a
 * cookie hint; the tokens are only visible here.
 *
 *   <ProtectedRoute>                                  signed-in pages
 *   <ProtectedRoute redirectIfAuthenticatedTo="/app"> login and register
 */

"use client"

import { useRouter } from "next/navigation"
import { type ReactNode, useEffect, useState } from "react"

import { Spinner } from "@cortex/ui"

import { useSessionRestore } from "@/hooks/auth/useSessionRestore"
import { resolvePostAuthDestination } from "@/lib/auth/post-auth-destination"
import { clearAuthHintCookie, useAuthStore } from "@/lib/auth/store"

export interface ProtectedRouteProps {
  children: ReactNode
  /** Set on public auth pages: where a signed-in user goes without a `?next=`. */
  redirectIfAuthenticatedTo?: string
}

function useMounted(): boolean {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  return mounted
}

function GateSpinner({ label }: { label?: string }) {
  return (
    <output
      className="flex min-h-screen items-center justify-center bg-background"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Spinner size="lg" />
        {label ? <p className="text-sm">{label}</p> : null}
      </div>
    </output>
  )
}

function PublicAuthGate({ children, redirectTo }: { children: ReactNode; redirectTo: string }) {
  const router = useRouter()
  const hydrated = useAuthStore((s) => s.hydrated)
  // An expired token counts too, as in AuthRequiredGate.
  const isAuthed = useAuthStore((s) => s.accessToken !== null)
  const ready = useMounted() && hydrated

  useEffect(() => {
    if (!ready || !isAuthed) return
    // Another tab may have removed the shared cookie; without it the middleware sends us back here.
    useAuthStore.getState().restore()
    const next = new URLSearchParams(window.location.search).get("next")
    router.replace((next ? resolvePostAuthDestination(next) : redirectTo) as never)
  }, [ready, isAuthed, redirectTo, router])

  if (!ready) return <GateSpinner />
  if (isAuthed) return <GateSpinner label="Redirecting to dashboard…" />
  return <>{children}</>
}

function AuthRequiredGate({ children }: { children: ReactNode }) {
  const router = useRouter()
  const hydrated = useAuthStore((s) => s.hydrated)
  const restored = useAuthStore((s) => s.restored)
  // An expired token still counts: the API client refreshes it on the next request.
  const hasSession = useAuthStore((s) => s.accessToken !== null)
  const { isRestoring } = useSessionRestore()
  const ready = useMounted() && hydrated && restored && !isRestoring

  useEffect(() => {
    if (!ready || hasSession) return
    // A left-over cookie would make the middleware bounce /login back to /app forever.
    clearAuthHintCookie()
    const here = window.location.pathname + window.location.search
    router.replace(`/login?next=${encodeURIComponent(here)}` as never)
  }, [ready, hasSession, router])

  if (!ready) return <GateSpinner label="Restoring your session…" />
  if (!hasSession) return <GateSpinner label="Redirecting to sign in…" />
  return <>{children}</>
}

export function ProtectedRoute({ children, redirectIfAuthenticatedTo }: ProtectedRouteProps) {
  if (redirectIfAuthenticatedTo) {
    return <PublicAuthGate redirectTo={redirectIfAuthenticatedTo}>{children}</PublicAuthGate>
  }
  return <AuthRequiredGate>{children}</AuthRequiredGate>
}
