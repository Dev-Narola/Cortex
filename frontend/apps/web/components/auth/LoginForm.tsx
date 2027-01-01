/**
 * LoginForm: email and password. Only when the same pair opens several workspaces (409)
 * does the user pick one, by name.
 */

"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { useForm } from "react-hook-form"

import { ApiError } from "@cortex/api-client"
import { Button } from "@cortex/ui"

import { type LoginInput, loginSchema } from "@/lib/auth/login.schema"
import { resolvePostAuthDestination } from "@/lib/auth/post-auth-destination"
import { toSession } from "@/lib/auth/session"
import { useAuthStore } from "@/lib/auth/store"
import { toFrontendError } from "@/lib/http/errors"
import { login } from "@/services/auth"

import { Field } from "./Field"

interface Workspace {
  slug: string
  name: string
}

function workspacesFrom(err: unknown): Workspace[] {
  if (!(err instanceof ApiError) || err.status !== 409) return []
  const body = err.body as { data?: { workspaces?: Workspace[] } } | null
  return body?.data?.workspaces ?? []
}

export function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const storeLogin = useAuthStore((s) => s.login)

  const [error, setError] = useState<string | null>(null)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const chooserRef = useRef<HTMLFieldSetElement>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  })

  // The button that had the focus is gone; move to the choice so it is read out.
  useEffect(() => {
    if (workspaces.length > 0) chooserRef.current?.focus()
  }, [workspaces])

  async function signIn(values: LoginInput, tenantSlug?: string) {
    setError(null)
    try {
      const data = await login({ ...values, ...(tenantSlug ? { tenant_slug: tenantSlug } : {}) })
      storeLogin(toSession(data))
      router.push(resolvePostAuthDestination(searchParams.get("next")) as never)
    } catch (err) {
      const choices = workspacesFrom(err)
      setWorkspaces(choices)
      if (choices.length > 0) return
      const fe = toFrontendError(err)
      setError(fe.kind === "unauthorized" ? "Wrong email or password." : fe.message)
    }
  }

  // Two workspaces can have the same name; only then is the slug shown too.
  const isDuplicateName = (name: string) => workspaces.filter((w) => w.name === name).length > 1

  return (
    <form
      onSubmit={handleSubmit((values) => signIn(values))}
      className="space-y-5"
      aria-label="Sign in"
      noValidate
    >
      <Field
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register("email", { onChange: () => setWorkspaces([]) })}
      />
      <Field
        id="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        error={errors.password?.message}
        aside={
          <Link
            href={"/reset-password" as never}
            className="rounded-sm text-sm text-brand-ink underline-offset-4 [@media(pointer:coarse)]:-my-3 [@media(pointer:coarse)]:py-3 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Forgot password?
          </Link>
        }
        {...register("password", { onChange: () => setWorkspaces([]) })}
      />

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {workspaces.length > 0 ? (
        <fieldset ref={chooserRef} tabIndex={-1} className="space-y-2 outline-none">
          <legend className="mb-3 w-full border-t border-foreground pt-3 text-sm font-medium text-foreground">
            You are in several workspaces. Choose one to open.
          </legend>
          {workspaces.map((workspace) => (
            <Button
              key={workspace.slug}
              type="button"
              variant="outline"
              className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left [overflow-wrap:anywhere]"
              disabled={isSubmitting}
              onClick={handleSubmit((values) => signIn(values, workspace.slug))}
            >
              {isDuplicateName(workspace.name)
                ? `${workspace.name} (${workspace.slug})`
                : workspace.name}
            </Button>
          ))}
        </fieldset>
      ) : (
        <Button type="submit" className="w-full" loading={isSubmitting}>
          {isSubmitting ? "Signing in…" : "Sign in"}
        </Button>
      )}
    </form>
  )
}
