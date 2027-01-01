import { Suspense } from "react"

import { AuthLayout, LoginForm, ProtectedRoute } from "@/components/auth"

export const dynamic = "force-dynamic"

export const metadata = { title: "Sign in" }

export default function LoginPage() {
  return (
    <ProtectedRoute redirectIfAuthenticatedTo="/app">
      <AuthLayout
        title="Sign in to Cortex"
        link={{ before: "Don't have an account?", href: "/register", label: "Create one" }}
      >
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </AuthLayout>
    </ProtectedRoute>
  )
}
