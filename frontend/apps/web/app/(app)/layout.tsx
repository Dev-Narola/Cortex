/** Layout of every signed-in page: auth gate, sidebar, topbar and the shared document drawer. */

"use client"

import { usePathname } from "next/navigation"
import { type ReactNode, useState } from "react"

import { Button, Drawer, DrawerClose, DrawerContent, DrawerTitle, Icon } from "@cortex/ui"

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
  // Chat, documents and the graph are edge-to-edge workspaces; other pages sit in a padded column.
  const fullBleed = /^\/(chat|app\/documents|app\/graph)(\/|$)/.test(pathname)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <div className="hidden md:block">
        <AppSidebar state="expanded" />
      </div>

      {/* Mobile drawer: Radix Dialog gives the focus trap, Esc and focus return. */}
      <Drawer open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <DrawerContent
          side="left"
          aria-describedby={undefined}
          className="w-72 gap-0 bg-background-2 p-0 md:hidden"
        >
          <DrawerTitle className="sr-only">Navigation</DrawerTitle>
          <AppSidebar state="mobile" onNavigate={() => setMobileNavOpen(false)} />
          <DrawerClose asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close navigation"
              className="absolute top-2 right-2"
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
          className={
            fullBleed
              ? "flex-1 overflow-y-auto"
              : "flex-1 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8"
          }
        >
          <div
            key={navItemFor(pathname)?.href ?? pathname}
            className={fullBleed ? "animate-rise-in h-full" : "animate-rise-in"}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
