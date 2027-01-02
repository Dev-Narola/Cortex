/** The audit log: filters, one page of events, and the details of one event. */

"use client"

import { useState } from "react"

import { Button, EmptyState, PageHeader } from "@cortex/ui"

import { useAuditLog } from "@/hooks/audit"
import { useTeamMembers } from "@/hooks/team"
import { toFrontendError } from "@/lib/http/errors"
import type { AuditEvent } from "@/services/audit"

import { LoadError, RowsSkeleton } from "../load-states"
import { AuditLogDetail } from "./audit-log-detail"
import { AuditLogFilters, type AuditLogFiltersValue } from "./audit-log-filters"
import { AuditLogTable } from "./audit-log-table"

const PAGE_SIZE = 50

/** A day in the reader's time zone, as the moment the API understands. */
function dayBoundary(date: string, time: string): string {
  const at = new Date(`${date}T${time}`)
  return Number.isNaN(at.getTime()) ? date : at.toISOString()
}

export function AuditLogPanel() {
  const [filters, setFilters] = useState<AuditLogFiltersValue>({})
  // The cursor of every page after the first, up to the one on screen.
  const [cursors, setCursors] = useState<ReadonlyArray<string>>([])
  const [openEvent, setOpenEvent] = useState<AuditEvent | null>(null)

  const cursor = cursors.at(-1)
  const { data, isLoading, isLoadingError, error, refetch } = useAuditLog({
    limit: PAGE_SIZE,
    cursor,
    action: filters.action,
    resource_type: filters.resource_type,
    start_date: filters.start_date && dayBoundary(filters.start_date, "00:00:00"),
    end_date: filters.end_date && dayBoundary(filters.end_date, "23:59:59.999"),
  })
  // Events hold ids only. Who may read the log may also list the team.
  const team = useTeamMembers(data !== undefined)
  const people = new Map(team.data?.map((m) => [m.id, m.full_name || m.email]))

  const forbidden = isLoadingError && toFrontendError(error).status === 403
  const filtered = Object.values(filters).some((v) => v !== undefined)

  return (
    <div data-testid="audit-log-panel" className="space-y-6">
      <PageHeader
        title="Audit log"
        description="Who did what in this workspace, newest first. Nobody can change or delete an entry."
      />

      {forbidden ? null : (
        <AuditLogFilters
          value={filters}
          onChange={(next) => {
            setFilters(next)
            setCursors([])
          }}
        />
      )}

      {isLoadingError ? (
        <LoadError
          what="the audit log"
          error={error}
          onRetry={refetch}
          forbidden="Only owners and admins can. Ask one of them if you need to know what happened."
        />
      ) : isLoading || !data ? (
        <RowsSkeleton what="the audit log" rows={8} data-testid="audit-log-skeleton" />
      ) : data.items.length === 0 && cursor === undefined ? (
        <EmptyState
          icon="ScrollText"
          title={filtered ? "No activity matches these filters" : "No activity yet"}
          description={
            filtered
              ? "Change or clear the filters to see other events."
              : "Sign-ins and changes to documents, people and keys appear here."
          }
          data-testid="audit-log-empty"
        />
      ) : (
        <div className="glass space-y-4 rounded-2xl p-4 sm:p-6" data-testid="audit-log-body">
          <AuditLogTable events={data.items} people={people} onOpen={setOpenEvent} />
          <nav
            aria-label="Pages of the audit log"
            className="flex flex-wrap items-center justify-between gap-3"
            data-testid="audit-log-pagination"
          >
            <p className="text-xs text-muted-foreground">
              {data.items.length} {data.items.length === 1 ? "event" : "events"} on this page
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCursors(cursors.slice(0, -1))}
                disabled={cursor === undefined}
                data-testid="audit-log-pagination-prev"
              >
                Newer
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => data.next_cursor && setCursors([...cursors, data.next_cursor])}
                disabled={data.next_cursor === null}
                data-testid="audit-log-pagination-next"
              >
                Older
              </Button>
            </div>
          </nav>
        </div>
      )}

      <AuditLogDetail event={openEvent} people={people} onClose={() => setOpenEvent(null)} />
    </div>
  )
}
