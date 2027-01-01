import { AuthLayout, ProtectedRoute, RegisterForm } from "@/components/auth"

export const dynamic = "force-dynamic"

export const metadata = { title: "Create account" }

export default function RegisterPage() {
  return (
    <ProtectedRoute redirectIfAuthenticatedTo="/app">
      <AuthLayout
        title="Create your account"
        description="You get your own workspace. You can invite your team later."
        link={{ before: "Already have an account?", href: "/login", label: "Sign in" }}
      >
        <RegisterForm />
      </AuthLayout>
    </ProtectedRoute>
  )
}
