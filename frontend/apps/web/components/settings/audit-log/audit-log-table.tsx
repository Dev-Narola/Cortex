/** One row per audit event: when, who, what, and the thing it happened to. */

"use client"

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@cortex/ui"

import { type AuditEvent, actionLabel, resourceTypeLabel, shortResourceId } from "@/services/audit"

import { formatDateTime } from "@/lib/utils/format"
import { type People, actorOf, thingNameOf } from "./event-names"

export interface AuditLogTableProps {
  events: ReadonlyArray<AuditEvent>
  people: People
  onOpen: (event: AuditEvent) => void
}

export function AuditLogTable({ events, people, onOpen }: AuditLogTableProps) {
  return (
    <Table data-testid="audit-log-table">
      <TableHeader>
        <TableRow>
          <TableHead className="hidden pl-3 sm:table-cell">Time</TableHead>
          <TableHead className="hidden sm:table-cell">Person</TableHead>
          <TableHead className="pl-0 sm:pl-4">What happened</TableHead>
          <TableHead className="hidden pr-3 sm:table-cell">To what</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((event) => {
          const actor = actorOf(event, people)
          const thing = thingNameOf(event, people) ?? shortResourceId(event.resource_id)
          return (
            <TableRow
              key={event.id}
              interactive
              onClick={() => onOpen(event)}
              data-testid={`audit-log-row-${event.id}`}
            >
              <TableCell className="tabular hidden whitespace-nowrap pl-3 align-top sm:table-cell text-muted-foreground">
                {formatDateTime(event.created_at)}
              </TableCell>
              <TableCell className="hidden align-top sm:table-cell">
                <p className="max-w-48 truncate" title={actor.name}>
                  {actor.name}
                </p>
                {actor.id && !people.has(actor.id) ? (
                  <p className="font-mono text-xs text-muted-foreground">
                    {shortResourceId(actor.id)}
                  </p>
                ) : null}
              </TableCell>
              <TableCell className="pl-0 align-top sm:pl-4">
                {/* The click goes up to the row, which opens the details. */}
                <button
                  type="button"
                  data-testid={`audit-log-action-${event.id}`}
                  className="cursor-pointer rounded-sm text-left font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {actionLabel(event.action)}
                </button>
                <div className="space-y-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere] sm:hidden">
                  <p>{thing}</p>
                  <p>{`${actor.name}, ${formatDateTime(event.created_at)}`}</p>
                </div>
              </TableCell>
              <TableCell className="hidden pr-3 align-top sm:table-cell">
                <p className="max-w-72 truncate" title={thing}>
                  {thing}
                </p>
                <p className="text-xs text-muted-foreground">
                  {resourceTypeLabel(event.resource_type)}
                </p>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
