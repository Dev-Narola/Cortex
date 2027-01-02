/** The navigation. Items that the API refuses to members and viewers are hidden for them. */

"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import type { ReactNode } from "react"

import { Icon, type IconName, SidebarItem, TooltipRoot, cn } from "@cortex/ui"

import { useAuthStore } from "@/lib/auth/store"

interface NavItem {
  href: string
  label: string
  icon: IconName
  /** The API refuses everybody below this role. */
  minRole?: "member" | "admin"
}

interface NavGroup {
  label: string
  items: readonly NavItem[]
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { href: "/app/dashboard", label: "Dashboard", icon: "House" },
      { href: "/chat", label: "Chat", icon: "MessageSquare" },
      { href: "/app/documents", label: "Documents", icon: "FileText" },
      { href: "/app/search", label: "Search", icon: "Search" },
      { href: "/app/graph", label: "Graph", icon: "Network" },
      { href: "/app/agents", label: "Agents", icon: "Bot" },
    ],
  },
  {
    label: "Access",
    items: [
      { href: "/app/settings/team", label: "Team", icon: "Users", minRole: "admin" },
      { href: "/app/settings/api-keys", label: "API keys", icon: "KeyRound", minRole: "member" },
      { href: "/app/settings/mcp", label: "MCP", icon: "Workflow" },
    ],
  },
  {
    label: "Records",
    items: [
      { href: "/app/settings/usage", label: "Usage", icon: "ChartColumn" },
      { href: "/app/settings/audit-log", label: "Audit log", icon: "ScrollText", minRole: "admin" },
    ],
  },
] as const

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items)

/** The nav entry owning `pathname` (longest matching prefix), if any. */
export function navItemFor(pathname: string): NavItem | undefined {
  return NAV_ITEMS.filter((i) => isActive(pathname, i.href)).sort(
    (a, b) => b.href.length - a.href.length,
  )[0]
}

export interface SidebarNavProps {
  /** Hide labels (icon-only mode). Default `false`. */
  collapsed?: boolean
  onNavigate?: () => void
}

export function SidebarNav({ collapsed = false, onNavigate }: SidebarNavProps): ReactNode {
  const pathname = usePathname() ?? ""
  const role = useAuthStore((s) => s.user?.role)
  const isAdmin = role === "owner" || role === "admin"

  return (
    <nav
      aria-label="App sections"
      className={cn("flex flex-col gap-5", collapsed ? "px-2" : "px-3")}
    >
      {NAV_GROUPS.map((group) => {
        const items = group.items.filter(
          (i) => isAdmin || !i.minRole || (i.minRole === "member" && role === "member"),
        )
        if (items.length === 0) return null
        return (
          <div key={group.label}>
            {collapsed ? (
              <div className="mx-2 mb-2 h-px bg-foreground/10" aria-hidden />
            ) : (
              <p className="mb-1 px-3.5 text-xs text-faint">{group.label}</p>
            )}
            <ul className="flex flex-col gap-0.5" aria-label={collapsed ? group.label : undefined}>
              {items.map((item) => {
                const active = isActive(pathname, item.href)
                const link = (
                  <SidebarItem
                    asChild
                    state={active ? "active" : "default"}
                    className={collapsed ? "justify-center px-0" : undefined}
                  >
                    <Link
                      href={item.href as never}
                      onClick={onNavigate}
                      aria-label={collapsed ? item.label : undefined}
                    >
                      <Icon name={item.icon} size="sm" tone="current" />
                      {collapsed ? null : <span className="flex-1 truncate">{item.label}</span>}
                    </Link>
                  </SidebarItem>
                )
                return (
                  <li key={item.href}>
                    {collapsed ? (
                      <TooltipRoot content={item.label} side="right">
                        {link}
                      </TooltipRoot>
                    ) : (
                      link
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </nav>
  )
}
