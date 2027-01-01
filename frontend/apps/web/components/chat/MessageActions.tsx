/** Copy an answer, or ask its question again. */

"use client"

import { Button, Icon } from "@cortex/ui"

import { useSendMessage } from "@/hooks/chat"

import { useClipboard } from "./useClipboard"

export interface MessageActionsProps {
  content: string
  isBusy: boolean
  conversationId: string
  /** The question before this answer. Without it the answer cannot be written again. */
  question?: string
}

export function MessageActions({ content, isBusy, conversationId, question }: MessageActionsProps) {
  const { state, error, copy } = useClipboard()
  const send = useSendMessage(conversationId)

  return (
    <div data-message-actions className="mt-3 -ml-3 flex flex-wrap items-center">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void copy(content)}
        disabled={isBusy}
        aria-label="Copy answer"
      >
        <Icon name={state === "success" ? "Check" : "Copy"} tone="current" />
        {state === "success" ? "Copied" : "Copy"}
      </Button>
      {question ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => send(question)}
          disabled={isBusy}
          aria-label="Regenerate answer"
        >
          <Icon name="RefreshCw" tone="current" />
          Answer again
        </Button>
      ) : null}
      {state === "error" ? (
        <output className="ml-3 text-xs text-destructive">
          {error?.message ?? "Couldn't copy to the clipboard."}
        </output>
      ) : null}
    </div>
  )
}
