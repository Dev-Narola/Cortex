/** Opens the search page, or focuses its field when already there. Also on Ctrl/Cmd+K. */

"use client"

import { usePathname, useRouter } from "next/navigation"
import { type ReactNode, useCallback, useEffect } from "react"

import { Icon } from "@cortex/ui"

export function GlobalSearch(): ReactNode {
  const router = useRouter()
  const pathname = usePathname()

  const open = useCallback(() => {
    if (pathname === "/app/search") document.getElementById("search-q")?.focus()
    else router.push("/app/search" as never)
  }, [pathname, router])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        open()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  return (
    <button
      type="button"
      onClick={open}
      aria-keyshortcuts="Control+K Meta+K"
      className="inline-flex h-9 w-full min-w-0 max-w-md cursor-pointer items-center gap-2 rounded-md border border-border bg-background-2 px-3 text-left text-sm text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon name="Search" size="sm" tone="current" />
      <span className="flex-1 truncate">Search your documents</span>
      <kbd className="hidden font-mono text-xs text-faint sm:inline">Ctrl K</kbd>
    </button>
  )
}
