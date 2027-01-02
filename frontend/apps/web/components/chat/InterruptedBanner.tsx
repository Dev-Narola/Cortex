/** Shown under an answer that stopped before its end. Retry asks the same question again. */

"use client"

import { Button, Icon } from "@cortex/ui"

import { useSendMessage } from "@/hooks/chat"

export interface InterruptedBannerProps {
  conversationId: string
  /** The question to send again. */
  content: string
}

export function InterruptedBanner({ conversationId, content }: InterruptedBannerProps) {
  const send = useSendMessage(conversationId)
  return (
    <output
      aria-live="polite"
      data-interrupted-banner
      className="mt-6 flex max-w-[42rem] flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-warning bg-card px-4 py-3 text-sm"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-foreground">Response interrupted</span>
        <span className="text-muted-foreground">
          The connection closed before the answer was finished.
        </span>
      </span>
      <Button
        variant="outline"
        size="sm"
        onClick={() => send(content)}
        aria-label="Retry the interrupted response"
      >
        <Icon name="RefreshCw" tone="current" />
        Retry
      </Button>
    </output>
  )
}
