/** One audit event in full, in a drawer. */

"use client"

import type { ReactNode } from "react"

import {
  Button,
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@cortex/ui"

import { type AuditEvent, actionLabel, resourceTypeLabel } from "@/services/audit"

import { formatDateTime } from "@/lib/utils/format"
import { type People, actorOf, thingNameOf } from "./event-names"

/** Never shown, even if the API sent one by mistake. */
const SECRET_KEYS: ReadonlySet<string> = new Set([
  "password",
  "token",
  "access_token",
  "refresh_token",
  "api_key",
  "secret",
  "authorization",
  "bearer",
  "jwt",
  "session_id",
  "cookie",
  "set_cookie",
  "raw_body",
  "request_body",
  "body",
  "stack",
  "stack_trace",
  "traceback",
  "document_content",
])

/** The simple values of the metadata; lists and objects are left out. */
function detailsOf(event: AuditEvent): Array<[string, string]> {
  return Object.entries(event.metadata ?? {}).flatMap(([key, value]): Array<[string, string]> => {
    const simple = value === null || ["string", "number", "boolean"].includes(typeof value)
    return simple && !SECRET_KEYS.has(key.toLowerCase()) ? [[key, String(value ?? "—")]] : []
  })
}

export function AuditLogDetail({
  event,
  people,
  onClose,
}: { event: AuditEvent | null; people: People; onClose: () => void }) {
  if (!event) return null
  const actor = actorOf(event, people)
  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <DrawerContent className="w-full sm:max-w-md" data-testid={`audit-log-detail-${event.id}`}>
        <DrawerHeader className="flex-row items-start justify-between gap-4 space-y-0">
          <div className="space-y-1.5">
            <DrawerTitle>{actionLabel(event.action)}</DrawerTitle>
            <DrawerDescription>{formatDateTime(event.created_at, "medium")}</DrawerDescription>
          </div>
          <DrawerClose asChild>
            <Button variant="ghost" size="sm" className="-mr-3 -mt-1.5">
              Close
            </Button>
          </DrawerClose>
        </DrawerHeader>
        <DrawerBody>
          <dl className="divide-y divide-divider border-t border-foreground">
            <Row name="Person">
              {actor.name}
              <Id>{actor.id}</Id>
            </Row>
            <Row name={resourceTypeLabel(event.resource_type)}>
              {thingNameOf(event, people)}
              <Id>{event.resource_id}</Id>
            </Row>
            {detailsOf(event).map(([key, value]) => (
              <Row key={key} name={<span className="font-mono text-xs">{key}</span>}>
                {value}
              </Row>
            ))}
            <Row name="Event">
              <span className="font-mono text-xs">{event.action}</span>
              <Id>{event.id}</Id>
            </Row>
          </dl>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  )
}

function Row({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4 py-3 text-sm [overflow-wrap:anywhere]">
      <dt className="text-muted-foreground">{name}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function Id({ children }: { children: string | null }) {
  return children ? (
    <span className="block font-mono text-xs text-muted-foreground">{children}</span>
  ) : null
}
