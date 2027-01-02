/** The cost of the month, large, and the two counts behind it. */

"use client"

import { Aura, DotNumber, Skeleton, TickScale } from "@cortex/ui"

import { useUsageSummary } from "@/hooks/usage"
import { formatCompact, formatCost, formatInt } from "@/lib/utils/format"

import { LoadError } from "../load-states"

// The API counts a month in UTC.
const days = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" })

export function UsageSummary() {
  const { data, isLoading, isLoadingError, error, refetch } = useUsageSummary()

  if (isLoadingError) return <LoadError what="the usage" error={error} onRetry={refetch} />
  if (isLoading || !data) {
    return (
      <output data-testid="usage-summary-skeleton" aria-label="Loading usage" className="block">
        <Skeleton size="h-64 w-full rounded-2xl" />
      </output>
    )
  }

  const tokens =
    data.embedding_tokens + data.completion_input_tokens + data.completion_output_tokens
  const from = new Date(data.period.from)
  const daysInMonth = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0))
  return (
    <section aria-label="This month">
      <Aura tone="orange" data-testid="usage-summary" className="flex flex-col gap-8 p-5 sm:p-7">
        <div className="flex flex-wrap justify-between gap-x-6 gap-y-3 text-aura-ink">
          <h2 className="text-lg font-medium tracking-[-0.02em]">Estimated cost</h2>
          <p
            data-testid="usage-stat-period"
            className="tabular rounded-full bg-aura-paper/85 px-3 py-1 text-xs"
          >
            {days.formatRange(from, new Date(data.period.to))}
          </p>
        </div>
        <p data-testid="usage-stat-cost" className="flex justify-center">
          <DotNumber value={formatCost(data.estimated_cost_usd)} className="h-16 sm:h-20" />
        </p>
        <TickScale count={daysInMonth.getUTCDate()} at={new Date(data.period.to).getUTCDate()} />
        <dl className="flex flex-wrap gap-2">
          <Figure label="Model calls" testId="usage-stat-requests">
            {formatInt(data.requests)}
          </Figure>
          <Figure label="Tokens" testId="usage-stat-tokens">
            {formatCompact(tokens)}
          </Figure>
        </dl>
      </Aura>
    </section>
  )
}

function Figure({ label, testId, children }: { label: string; testId: string; children: string }) {
  return (
    <div className="flex items-baseline gap-2 rounded-full bg-aura-paper/85 px-3.5 py-1.5 text-sm text-aura-ink">
      <dt>{label}</dt>
      <dd data-testid={testId} className="tabular font-semibold">
        {children}
      </dd>
    </div>
  )
}
