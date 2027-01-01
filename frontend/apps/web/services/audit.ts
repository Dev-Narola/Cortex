/** The audit log and its labels: a hand-written mirror of `/api/v1/audit-log`. */

import { apiConfig } from "@cortex/config"

import { getApiClient } from "@/lib/auth/api-client"

export interface AuditEvent {
  id: string
  tenant_id: string
  action: string
  actor_user_id: string | null
  actor_api_key_id: string | null
  resource_type: string | null
  resource_id: string | null
  metadata: Record<string, unknown>
  ip_address: string | null
  created_at: string
}

export interface AuditEventListResponse {
  items: ReadonlyArray<AuditEvent>
  /** Null when there are no more events. */
  next_cursor: string | null
}

export interface AuditLogQuery {
  /** The `next_cursor` of the page before, sent back unchanged. */
  cursor?: string
  /** 1 to 500. */
  limit: number
  action?: string
  resource_type?: string
  /** ISO 8601, included. */
  start_date?: string
  /** ISO 8601, not included. */
  end_date?: string
}

/** Newest first. Owners and admins only. */
export function getAuditLog(query: AuditLogQuery, signal?: AbortSignal) {
  return getApiClient().get<AuditEventListResponse>(apiConfig.paths.auditLog, {
    query: { ...query },
    signal,
  })
}

/** What the backend records, in words, by group. The filter lists the same. */
export const AUDIT_ACTIONS: Record<string, Record<string, string>> = {
  Documents: {
    document_created: "Document added",
    document_accessed: "Document opened",
    document_deleted: "Document deleted",
  },
  Conversations: {
    conversation_created: "Conversation started",
    conversation_accessed: "Conversation opened",
    conversation_renamed: "Conversation renamed",
    conversation_deleted: "Conversation deleted",
  },
  "Sign-in": {
    login_success: "Signed in",
    login_failure: "Sign-in failed",
  },
  People: {
    user_invited: "Person invited",
    user_updated: "Person changed",
    role_changed: "Role changed",
  },
  "API keys": {
    api_key_created: "API key created",
    api_key_revoked: "API key revoked",
  },
  Workspace: {
    tenant_created: "Workspace created",
    tenant_updated: "Workspace changed",
  },
}

const ACTION_LABELS: Record<string, string> = Object.assign({}, ...Object.values(AUDIT_ACTIONS))

/** An action that is not in the list yet is shown as it is. */
export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action
}

export const AUDIT_RESOURCES: Record<string, string> = {
  document: "Document",
  conversation: "Conversation",
  session: "Session",
  user: "Person",
  api_key: "API key",
  tenant: "Workspace",
}

export function resourceTypeLabel(type: string | null): string {
  return type ? (AUDIT_RESOURCES[type] ?? type) : "—"
}

export function shortResourceId(resourceId: string | null): string {
  if (!resourceId) return "—"
  if (resourceId.length <= 12) return resourceId
  return `${resourceId.slice(0, 8)}…`
}
