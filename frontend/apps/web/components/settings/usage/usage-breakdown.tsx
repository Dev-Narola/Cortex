/** The usage of the month by type of call, with the share of the cost. */

"use client"

import { Section, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@cortex/ui"

import { useUsageByType } from "@/hooks/usage"
import { formatCost, formatInt } from "@/lib/utils/format"
import { USAGE_TYPES, usageTypeLabel } from "@/services/usage"

import { LoadError, RowsSkeleton } from "../load-states"

const KNOWN_TYPES = Object.keys(USAGE_TYPES)

/** Known types in their own order, then types this page does not know yet. */
function byType(a: string, b: string): number {
  const rank = (type: string) => (KNOWN_TYPES.includes(type) ? KNOWN_TYPES.indexOf(type) : 99)
  return rank(a) - rank(b) || a.localeCompare(b)
}

/** "48,200 tokens": the first unit that the API counted. */
function amountOf(units: Record<string, number>): string {
  const unit =
    ["tokens", "units"].find((u) => u in units) ??
    Object.keys(units).find((key) => key !== "cost_usd")
  return unit ? `${formatInt(units[unit] ?? 0)} ${unit}` : "—"
}

export function UsageBreakdown() {
  const { data, isLoading, isLoadingError, error, refetch } = useUsageByType()
  const types = Object.entries(data?.by_event ?? {}).sort(([a], [b]) => byType(a, b))
  const total = data?.total_cost_usd ?? 0

  return (
    <Section title="By type">
      {isLoadingError ? (
        <LoadError
          what="the usage by type"
          error={error}
          onRetry={refetch}
          className="bg-transparent p-0 shadow-none"
        />
      ) : isLoading || !data ? (
        <RowsSkeleton
          what="usage by type"
          className="bg-transparent p-0 shadow-none sm:px-0"
          data-testid="usage-breakdown-skeleton"
        />
      ) : types.length === 0 ? (
        <p data-testid="usage-breakdown-empty" className="text-sm text-muted-foreground">
          No usage yet this month. It appears here after Cortex indexes a document or answers a
          question.
        </p>
      ) : (
        <Table data-testid="usage-breakdown">
          <TableHeader>
            <TableRow>
              <TableHead className="pl-0">Type</TableHead>
              <TableHead align="right">Amount</TableHead>
              {total > 0 ? (
                <TableHead className="hidden w-2/5 sm:table-cell">Share of the cost</TableHead>
              ) : null}
              <TableHead align="right" className="pr-0">
                Cost
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody data-testid="usage-breakdown-list">
            {types.map(([type, units]) => {
              const share = Math.round((100 * (units.cost_usd ?? 0)) / total)
              return (
                <TableRow key={type} data-testid={`usage-breakdown-row-${type}`}>
                  <TableCell
                    className="pl-0 font-medium"
                    data-testid={`usage-breakdown-label-${type}`}
                  >
                    {usageTypeLabel(type)}
                  </TableCell>
                  <TableCell align="right" className="tabular text-muted-foreground">
                    {amountOf(units)}
                  </TableCell>
                  {total > 0 ? (
                    <TableCell className="hidden sm:table-cell">
                      <div className="flex items-center gap-3">
                        <div aria-hidden className="h-2 flex-1 rounded-full bg-secondary">
                          <div
                            className="h-2 rounded-full bg-chart-2"
                            style={{ width: `${share}%` }}
                          />
                        </div>
                        <span className="tabular w-10 text-right text-xs text-muted-foreground">
                          {share}%
                        </span>
                      </div>
                    </TableCell>
                  ) : null}
                  <TableCell align="right" className="tabular pr-0">
                    {units.cost_usd === undefined ? "—" : formatCost(units.cost_usd)}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </Section>
  )
}
