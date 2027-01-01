"use client"

import { useQuery } from "@tanstack/react-query"

import { type AuditLogQuery, getAuditLog } from "@/services/audit"

/** One page of the audit log. The API answers 403 to members and viewers. */
export function useAuditLog(query: AuditLogQuery, enabled = true) {
  return useQuery({
    queryKey: ["audit-log", query],
    queryFn: ({ signal }) => getAuditLog(query, signal),
    enabled,
  })
}
