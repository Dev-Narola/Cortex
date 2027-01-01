/**
 * Where to go after sign-in: the `?next=` page, or the dashboard.
 * `next` comes from the URL, so anything that leaves our own origin is ignored (open redirect).
 */
export function resolvePostAuthDestination(next: string | null): string {
  const fallback = "/app/dashboard"
  if (!next?.startsWith("/")) return fallback
  try {
    // The URL parser also catches "//evil.com" and "/\evil.com"; "/..//evil.com" becomes "//evil.com".
    const url = new URL(next, window.location.origin)
    const path = url.pathname + url.search + url.hash
    return url.origin === window.location.origin && !path.startsWith("//") ? path : fallback
  } catch {
    return fallback
  }
}
