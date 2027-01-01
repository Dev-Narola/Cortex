import { AuthLayout, ResetPasswordForm } from "@/components/auth"

export const metadata = { title: "Reset password" }

export default async function ResetPasswordPage({
  searchParams,
}: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  const link = { href: "/login", label: "Back to sign in" }

  if (typeof token === "string" && token.length > 0) {
    return (
      <AuthLayout title="Set a new password" link={link}>
        <ResetPasswordForm token={token} />
      </AuthLayout>
    )
  }
  return (
    <AuthLayout title="Reset your password" link={link}>
      <p className="text-sm leading-relaxed">
        Ask an owner or admin of your workspace for a reset link. They create it on the Team page.
        The link works once and expires after an hour.
      </p>
    </AuthLayout>
  )
}
