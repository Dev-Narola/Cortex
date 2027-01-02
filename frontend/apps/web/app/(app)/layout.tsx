/** Layout of every signed-in page: auth gate, sidebar, topbar and the shared document drawer. */

"use client"

import { usePathname } from "next/navigation"
import { type ReactNode, useState } from "react"

import {
  Aurora,
  Button,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  Icon,
  cn,
} from "@cortex/ui"

import { ProtectedRoute } from "@/components/auth"
import { DocumentDetailDrawer } from "@/components/documents/detail/DocumentDetailDrawer"
import { RateLimitBanner } from "@/components/feedback/RateLimitBanner"
import { AppSidebar } from "@/components/navigation/AppSidebar"
import { navItemFor } from "@/components/navigation/SidebarNav"
import { Topbar } from "@/components/navigation/Topbar"

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <AppShell>
        {children}
        {/* The only mount of the document drawer; every page opens it through the selection store. */}
        <DocumentDetailDrawer />
      </AppShell>
    </ProtectedRoute>
  )
}

function AppShell({ children }: { children: ReactNode }) {
  // The entry animation replays per nav section, not per URL, so switching
  // conversations or opening a document doesn't remount the section's layout.
  const pathname = usePathname() ?? ""
  // Chat and the graph fill the window and scroll inside; other pages scroll as a whole.
  const fills = /^\/(chat|app\/graph)(\/|$)/.test(pathname)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  return (
    <div className="relative isolate flex h-dvh overflow-hidden bg-background text-foreground">
      <Aurora />
      <div className="hidden md:block">
        <AppSidebar state="expanded" />
      </div>

      {/* Mobile drawer: Radix Dialog gives the focus trap, Esc and focus return. */}
      <Drawer open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <DrawerContent
          side="left"
          aria-describedby={undefined}
          className="w-72 gap-0 p-0 md:hidden"
        >
          <DrawerTitle className="sr-only">Navigation</DrawerTitle>
          <AppSidebar state="mobile" onNavigate={() => setMobileNavOpen(false)} />
          <DrawerClose asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close navigation"
              className="absolute top-3 right-3"
            >
              <Icon name="X" tone="current" />
            </Button>
          </DrawerClose>
        </DrawerContent>
      </Drawer>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenMobileNav={() => setMobileNavOpen(true)} />
        <RateLimitBanner />
        <main
          id="main"
          className={cn(
            "flex-1 overflow-y-auto",
            fills ? "p-2 pt-0 md:pl-0" : "px-4 pt-2 pb-8 sm:px-6 sm:pt-4",
          )}
        >
          <div
            key={navItemFor(pathname)?.href ?? pathname}
            className={cn("animate-rise-in", fills && "h-full")}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
