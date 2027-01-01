/**
 * Sends people without a session to the login page before anything loads. It only sees a cookie
 * that says so, which anybody can set: `ProtectedRoute` looks at the tokens, and the API checks
 * them on every request.
 */

import { type NextRequest, NextResponse } from "next/server"

const AUTH_PAGES = ["/login", "/register"]

export function middleware({ cookies, nextUrl }: NextRequest) {
  const signedIn = cookies.get("cortex_auth_hint")?.value === "1"
  const onAuthPage = AUTH_PAGES.includes(nextUrl.pathname)
  if (signedIn !== onAuthPage) return NextResponse.next()

  const here = encodeURIComponent(nextUrl.pathname + nextUrl.search)
  return NextResponse.redirect(new URL(signedIn ? "/app" : `/login?next=${here}`, nextUrl))
}

// Not /reset-password or /accept-invite: a redirect would throw away the token in the link.
export const config = { matcher: ["/app/:path*", "/chat/:path*", "/login", "/register"] }
