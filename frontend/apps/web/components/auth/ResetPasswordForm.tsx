/** Redeems a reset link that an owner or admin made: the person chooses a new password. */

"use client"

import Link from "next/link"
import { type FormEvent, useState } from "react"

import { Button } from "@cortex/ui"

import { passwordError } from "@/lib/auth/password"
import { toFrontendError } from "@/lib/http/errors"
import { resetPassword } from "@/services/auth"

import { Field } from "./Field"

interface Errors {
  password?: string
  confirm?: string
  form?: string
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [errors, setErrors] = useState<Errors>({})
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)

  if (done) {
    return (
      <div className="space-y-5">
        <output className="block text-sm">
          Your password has been changed. Sign in with the new password.
        </output>
        <Button asChild className="w-full">
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    )
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const invalid = passwordError(password)
    if (invalid) return setErrors({ password: invalid })
    if (password !== confirm) return setErrors({ confirm: "The passwords don't match." })
    setErrors({})
    setSubmitting(true)
    try {
      await resetPassword({ token, password })
      setDone(true)
    } catch (err) {
      const fe = toFrontendError(err)
      setErrors({
        form:
          fe.kind === "unauthorized"
            ? "This reset link is invalid, expired, or already used. Ask for a new one."
            : fe.message,
      })
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" aria-label="Set a new password" noValidate>
      <Field
        id="new-password"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="8 to 72 characters."
        required
        error={errors.password}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <Field
        id="confirm-password"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        required
        error={errors.confirm}
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
      />
      {errors.form ? (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      ) : null}
      <Button type="submit" className="w-full" loading={submitting}>
        {submitting ? "Saving…" : "Set new password"}
      </Button>
    </form>
  )
}
