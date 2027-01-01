/** The logo and the current workspace, at the top of the sidebar. */

"use client"

import Link from "next/link"

import { Logo, TooltipRoot } from "@cortex/ui"

import { useCurrentTenant } from "@/hooks/tenant"
import { useAuthStore } from "@/lib/auth/store"

export interface SidebarWorkspaceProps {
  /** Logo mark only (icon rail). */
  collapsed?: boolean
  onNavigate?: () => void
}

export function SidebarWorkspace({ collapsed = false, onNavigate }: SidebarWorkspaceProps) {
  const tenant = useAuthStore((s) => s.tenant)
  const { data: current } = useCurrentTenant()
  const name = current?.name ?? tenant?.name ?? "Workspace"

  const home = (
    <Link
      href="/app/dashboard"
      onClick={onNavigate}
      aria-label="Cortex home"
      className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Logo size="md" showText={!collapsed} />
    </Link>
  )

  if (collapsed) {
    return (
      <div className="flex h-14 items-center justify-center">
        <TooltipRoot content={name} side="right">
          {home}
        </TooltipRoot>
      </div>
    )
  }

  return (
    <div className="px-4 pb-1">
      <div className="flex h-14 items-center">{home}</div>
      <p className="truncate text-sm font-semibold text-foreground" title={name}>
        {name}
      </p>
      {current?.plan ? (
        <p className="text-xs capitalize text-muted-foreground">{current.plan} plan</p>
      ) : null}
    </div>
  )
}
