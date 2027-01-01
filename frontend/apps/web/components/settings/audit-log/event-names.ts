/** Names for the ids in an audit event. */

import type { AuditEvent } from "@/services/audit"

/** The people of the workspace: id to name. */
export type People = ReadonlyMap<string, string>

export function actorOf(event: AuditEvent, people: People): { name: string; id: string | null } {
  if (event.actor_user_id) {
    return { name: people.get(event.actor_user_id) ?? "User", id: event.actor_user_id }
  }
  if (event.actor_api_key_id) return { name: "API key", id: event.actor_api_key_id }
  return { name: "Not signed in", id: null }
}

/** What the thing was called, as the event recorded it. */
export function thingNameOf(event: AuditEvent, people: People): string | undefined {
  const { filename, title, name, email, source_url } = event.metadata ?? {}
  const recorded = [filename, title, name, email, source_url].find(
    (v): v is string => typeof v === "string" && v !== "",
  )
  return recorded ?? people.get(event.resource_id ?? "")
}
