/** The backend's password rules: 8 characters minimum, 72 bytes maximum (a bcrypt limit). */
export function passwordError(password: string): string | null {
  // The API removes spaces at both ends before it checks the length.
  const value = password.trim()
  if (value.length < 8) return "Use at least 8 characters."
  if (new TextEncoder().encode(value).length > 72) {
    return "This password is too long. Use at most 72 characters (accents and emoji count as more than one)."
  }
  return null
}
