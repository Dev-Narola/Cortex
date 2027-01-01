/** "420ms", "1.2s", "12s". A step that did not finish has no time: "—". */
export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || ms < 0) return "—"
  if (ms < 1000) return `${Math.round(ms)}ms`
  const seconds = ms / 1000
  return seconds < 10 ? `${seconds.toFixed(1)}s` : `${Math.round(seconds)}s`
}
