/** Redeems an invitation link: the person chooses a password and is signed in. */

"use client"

import { useRouter } from "next/navigation"
import { type FormEvent, useState } from "react"

import { Button } from "@cortex/ui"

import { passwordError } from "@/lib/auth/password"
import { toSession } from "@/lib/auth/session"
import { useAuthStore } from "@/lib/auth/store"
import { toFrontendError } from "@/lib/http/errors"
import { acceptInvite } from "@/services/auth"

import { Field } from "./Field"

export function AcceptInviteForm({ token }: { token: string }) {
  const router = useRouter()
  const storeLogin = useAuthStore((s) => s.login)
  const [fullName, setFullName] = useState("")
  const [password, setPassword] = useState("")
  const [invalid, setInvalid] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!token) {
    return (
      <p role="alert" className="text-sm">
        This invitation link is incomplete. Ask the person who invited you to send it again.
      </p>
    )
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const problem = passwordError(password)
    setInvalid(problem)
    setError(null)
    if (problem) return
    setSubmitting(true)
    try {
      const data = await acceptInvite({
        token,
        password,
        ...(fullName.trim() ? { full_name: fullName.trim() } : {}),
      })
      storeLogin(toSession(data))
      router.push("/app/dashboard" as never)
    } catch (err) {
      const fe = toFrontendError(err)
      setError(
        fe.kind === "unauthorized" || fe.kind === "not_found" || fe.kind === "validation"
          ? "This invitation is invalid, expired, or already used. Ask for a new link."
          : fe.message,
      )
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" aria-label="Accept invitation" noValidate>
      <Field
        id="full_name"
        label="Full name (optional)"
        autoComplete="name"
        maxLength={255}
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
      />
      <Field
        id="password"
        label="Choose a password"
        type="password"
        autoComplete="new-password"
        hint="8 to 72 characters."
        required
        error={invalid ?? undefined}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="w-full" loading={submitting}>
        {submitting ? "Joining…" : "Join workspace"}
      </Button>
    </form>
  )
}
