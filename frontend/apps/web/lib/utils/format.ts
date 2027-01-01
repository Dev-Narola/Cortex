/** Dates and numbers as text: US English, the reader's own time zone. A broken value gives "—". */

function dateText(iso: string, style: Intl.DateTimeFormatOptions): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-US", style)
}

/** "Mar 14, 2026" */
export const formatDate = (iso: string) => dateText(iso, { dateStyle: "medium" })

/** "Mar 14, 2026, 9:00 AM". The time style "medium" adds the seconds. */
export const formatDateTime = (iso: string, timeStyle: "short" | "medium" = "short") =>
  dateText(iso, { dateStyle: "medium", timeStyle })

const relative = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" })

const UNITS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 365 * 24 * 60 * 60],
  ["month", 30 * 24 * 60 * 60],
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
  ["second", 1],
]

/** "5 minutes ago", "yesterday", "in 2 hours". Less than one second is "just now". */
export function formatRelative(iso: string, now: Date | number = Date.now()): string {
  const seconds = (new Date(iso).getTime() - Number(now)) / 1000
  if (Number.isNaN(seconds)) return "—"
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  }
  return "just now"
}

/** "1,234" */
export function formatInt(value: number): string {
  if (!Number.isFinite(value)) return "—"
  return Math.round(value).toLocaleString("en-US")
}

/** "1.2K", "3.4M" */
export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return "—"
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value)
}

/** Dollars. Amounts below one dollar keep four digits, so a small cost does not read as zero. */
export function formatCost(value: number): string {
  if (!Number.isFinite(value)) return "—"
  if (value > 0 && value < 0.0001) return "< $0.0001"
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: Math.abs(value) < 1 ? 4 : 2,
  })
}
