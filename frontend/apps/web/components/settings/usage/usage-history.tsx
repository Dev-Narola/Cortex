/** The newest calls to a model, one by one. Only owners and admins may read them. */

"use client"

import { Section, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@cortex/ui"

import { useUsageEvents } from "@/hooks/usage"
import { formatCost, formatDateTime, formatInt } from "@/lib/utils/format"
import { usageTypeLabel } from "@/services/usage"

import { LoadError, RowsSkeleton } from "../load-states"

export function UsageHistory() {
  const { data, isLoading, isLoadingError, error, refetch } = useUsageEvents()

  return (
    <Section
      title="History"
      description={data?.length ? `The newest ${data.length} calls.` : undefined}
    >
      {isLoadingError ? (
        <LoadError
          what="the history"
          error={error}
          onRetry={refetch}
          className="bg-transparent p-0 shadow-none"
        />
      ) : isLoading || !data ? (
        <RowsSkeleton
          what="usage history"
          rows={6}
          className="bg-transparent p-0 shadow-none sm:px-0"
          data-testid="usage-history-skeleton"
        />
      ) : data.length === 0 ? (
        <p data-testid="usage-history-empty" className="text-sm text-muted-foreground">
          No calls yet. Each call to a model gets its own row here.
        </p>
      ) : (
        <Table data-testid="usage-history">
          <TableHeader>
            <TableRow>
              <TableHead className="hidden pl-0 sm:table-cell">Time</TableHead>
              <TableHead className="pl-0 sm:pl-4">Type</TableHead>
              <TableHead align="right">Amount</TableHead>
              <TableHead align="right" className="pr-0">
                Cost
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((event) => (
              <TableRow key={event.id} data-testid={`usage-history-row-${event.id}`}>
                <TableCell className="tabular hidden whitespace-nowrap pl-0 text-muted-foreground sm:table-cell">
                  {formatDateTime(event.created_at)}
                </TableCell>
                <TableCell className="pl-0 sm:pl-4">
                  <p>{usageTypeLabel(event.event_type)}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {[event.provider, event.model].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-xs text-muted-foreground sm:hidden">
                    {formatDateTime(event.created_at)}
                  </p>
                </TableCell>
                <TableCell
                  align="right"
                  className="tabular whitespace-nowrap text-muted-foreground"
                >
                  {formatInt(event.units)} {event.unit_type}
                </TableCell>
                <TableCell
                  align="right"
                  className="tabular pr-0"
                  data-testid={`usage-history-cost-${event.id}`}
                >
                  {formatCost(event.cost_usd)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Section>
  )
}
