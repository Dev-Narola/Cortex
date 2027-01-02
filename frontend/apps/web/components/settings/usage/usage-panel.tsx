/** What the workspace used this month and what that is estimated to cost. */

"use client"

import { PageHeader } from "@cortex/ui"

import { useCurrentUserRole } from "@/hooks/auth/useCurrentUserRole"

import { UsageBreakdown } from "./usage-breakdown"
import { UsageHistory } from "./usage-history"
import { UsageSummary } from "./usage-summary"

export function UsagePanel() {
  const role = useCurrentUserRole()
  return (
    <div data-testid="usage-panel" className="space-y-5">
      <PageHeader
        title="Usage"
        description="Cortex counts every call to a model provider. The cost is an estimate: a model without a known price counts as zero."
      />
      <UsageSummary />
      <UsageBreakdown />
      {role === "owner" || role === "admin" ? <UsageHistory /> : null}
    </div>
  )
}
