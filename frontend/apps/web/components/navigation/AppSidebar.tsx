/** The left rail. Ctrl/Cmd+B folds it; the choice is kept in localStorage. */

"use client"

import { type ReactNode, useEffect, useState } from "react"

import { Icon, Sidebar, TooltipRoot } from "@cortex/ui"

import { SidebarNav } from "./SidebarNav"
import { SidebarWorkspace } from "./SidebarWorkspace"

const COLLAPSED_KEY = "cortex.sidebar.collapsed"

export type AppSidebarState = "expanded" | "collapsed" | "mobile"

export interface AppSidebarProps {
  /** `mobile` for the drawer variant; `expanded`/`collapsed` for the rail. */
  state: AppSidebarState
  /** Called when a link is chosen: the phone drawer closes. */
  onNavigate?: () => void
}

export function AppSidebar({ state, onNavigate }: AppSidebarProps): ReactNode {
  // Persist the user's expanded/collapsed preference.
  // The mobile variant never reads or writes this.
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined") return
    if (state === "mobile") return
    const stored = window.localStorage.getItem(COLLAPSED_KEY)
    if (stored === "1") setCollapsed(true)
  }, [state])

  useEffect(() => {
    if (typeof window === "undefined") return
    if (state === "mobile") return
    window.localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0")
  }, [collapsed, state])

  // Ctrl/Cmd+B toggles expanded ↔ collapsed.
  useEffect(() => {
    if (typeof window === "undefined") return
    if (state === "mobile") return
    function onKey(e: KeyboardEvent) {
      const isMod = e.metaKey || e.ctrlKey
      if (isMod && (e.key === "b" || e.key === "B")) {
        e.preventDefault()
        setCollapsed((c) => !c)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [state])

  const resolvedState: AppSidebarState =
    state === "mobile" ? "mobile" : collapsed ? "collapsed" : "expanded"

  return (
    <Sidebar state={resolvedState} aria-label="Primary navigation">
      <SidebarWorkspace collapsed={resolvedState === "collapsed"} onNavigate={onNavigate} />

      <div className="flex-1 overflow-y-auto py-4">
        <SidebarNav collapsed={resolvedState === "collapsed"} onNavigate={onNavigate} />
      </div>

      {state !== "mobile" ? (
        <div className="p-3">
          <TooltipRoot content={collapsed ? "Expand sidebar" : "Collapse sidebar"} side="right">
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-pressed={collapsed}
              className="flex h-9 w-full cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-glass hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon name={collapsed ? "ChevronsRight" : "ChevronsLeft"} className="h-4 w-4" />
            </button>
          </TooltipRoot>
        </div>
      ) : null}
    </Sidebar>
  )
}
