/** On a phone: the way to the other conversations. On a wide screen only the title for screen readers. */

"use client"

import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { Button, Drawer, DrawerContent, DrawerTitle, Icon } from "@cortex/ui"

import { ConversationHistory } from "./history/ConversationHistory"

export function ConversationHeader({ title }: { title?: string | null }) {
  const router = useRouter()
  const pathname = usePathname()
  const [historyOpen, setHistoryOpen] = useState(false)

  // Picking a conversation navigates; close the drawer when the route changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger
  useEffect(() => setHistoryOpen(false), [pathname])

  return (
    <div className="flex items-center gap-2 border-b border-border px-2 py-1.5 md:sr-only">
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={() => setHistoryOpen(true)}
        aria-label="Show conversations"
      >
        <Icon name="PanelLeft" tone="current" />
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-sm font-semibold" title={title ?? undefined}>
        {title ?? "New conversation"}
      </h1>
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={() => router.push("/chat" as never)}
        aria-label="Start a new conversation"
      >
        <Icon name="Plus" tone="current" />
      </Button>
      <Drawer open={historyOpen} onOpenChange={setHistoryOpen}>
        <DrawerContent
          side="left"
          aria-describedby={undefined}
          className="w-80 gap-0 p-0 md:hidden"
        >
          <DrawerTitle className="sr-only">Conversations</DrawerTitle>
          <ConversationHistory className="border-r-0" onNavigate={() => setHistoryOpen(false)} />
        </DrawerContent>
      </Drawer>
    </div>
  )
}
