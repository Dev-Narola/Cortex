/** The cost of the month, large, and the two counts behind it. */

"use client"

import { Section, Skeleton } from "@cortex/ui"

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
      <Section>
        <output
          data-testid="usage-summary-skeleton"
          aria-label="Loading usage"
          className="flex flex-wrap items-end gap-x-14 gap-y-6"
        >
          <Skeleton size="h-20 w-52" />
          <Skeleton size="h-12 w-24" />
          <Skeleton size="h-12 w-24" />
        </output>
      </Section>
    )
  }

  const tokens =
    data.embedding_tokens + data.completion_input_tokens + data.completion_output_tokens
  return (
    <Section aria-label="This month">
      <dl data-testid="usage-summary" className="flex flex-wrap items-end gap-x-14 gap-y-6">
        <div>
          <dt className="text-sm text-muted-foreground">
            Estimated cost,{" "}
            <span data-testid="usage-stat-period">
              {days.formatRange(new Date(data.period.from), new Date(data.period.to))}
            </span>
          </dt>
          <dd
            data-testid="usage-stat-cost"
            className="tabular mt-1 text-5xl font-semibold leading-none tracking-tight"
          >
            {formatCost(data.estimated_cost_usd)}
          </dd>
        </div>
        <Figure label="Model calls" testId="usage-stat-requests">
          {formatInt(data.requests)}
        </Figure>
        <Figure label="Tokens" testId="usage-stat-tokens">
          {formatCompact(tokens)}
        </Figure>
      </dl>
    </Section>
  )
}

function Figure({ label, testId, children }: { label: string; testId: string; children: string }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd data-testid={testId} className="tabular mt-1 text-xl leading-none">
        {children}
      </dd>
    </div>
  )
}
