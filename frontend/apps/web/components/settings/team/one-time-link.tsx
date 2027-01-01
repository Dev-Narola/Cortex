/** A link that works once. Cortex sends no email, so the person who made it passes it on. */

import { CopyField } from "../copy-field"

function duration(seconds: number): string {
  const hours = Math.round(seconds / 3600)
  if (hours < 1) return `${Math.round(seconds / 60)} minutes`
  return hours === 1 ? "1 hour" : `${hours} hours`
}

export function OneTimeLink({
  label,
  path,
  expiresIn,
}: { label: string; path: string; expiresIn: number }) {
  return (
    <div className="space-y-2">
      <CopyField label={label} value={`${window.location.origin}${path}`} />
      <p className="text-sm text-muted-foreground">
        It works once and expires in {duration(expiresIn)}. Cortex sends no email, so pass it on
        yourself.
      </p>
    </div>
  )
}
