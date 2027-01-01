import { redirect } from "next/navigation"

// Without a token, /reset-password says who can make a reset link.
export default function ForgotPasswordPage() {
  redirect("/reset-password")
}
