/** RegisterForm: creates an account and its workspace, then opens the dashboard. */

"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"

import { Button } from "@cortex/ui"

import { type RegisterInput, registerSchema } from "@/lib/auth/register.schema"
import { toSession } from "@/lib/auth/session"
import { useAuthStore } from "@/lib/auth/store"
import { toFrontendError } from "@/lib/http/errors"
import { register as registerUser } from "@/services/auth"

import { Field } from "./Field"

export function RegisterForm() {
  const router = useRouter()
  const storeLogin = useAuthStore((s) => s.login)
  const [serverError, setServerError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirm_password: "",
    },
  })

  async function onSubmit(values: RegisterInput) {
    setServerError(null)
    try {
      const data = await registerUser({
        full_name: values.name,
        email: values.email,
        password: values.password,
      })
      storeLogin(toSession(data))
      router.push("/app/dashboard" as never)
    } catch (err) {
      setServerError(toFrontendError(err).message)
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="space-y-5"
      aria-label="Create your account"
      noValidate
    >
      <Field
        id="name"
        label="Name"
        autoComplete="name"
        error={errors.name?.message}
        {...register("name")}
      />
      <Field
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register("email")}
      />
      <Field
        id="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters, with a small letter, a capital letter and a digit."
        error={errors.password?.message}
        {...register("password")}
      />
      <Field
        id="confirm_password"
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        error={errors.confirm_password?.message}
        {...register("confirm_password")}
      />

      {serverError ? (
        <p className="text-sm text-destructive" role="alert">
          {serverError}
        </p>
      ) : null}

      <Button type="submit" className="w-full" loading={isSubmitting}>
        {isSubmitting ? "Creating account…" : "Create account"}
      </Button>
    </form>
  )
}
