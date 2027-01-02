/** Asks before a conversation is deleted, in place of its row. */

import { useEffect, useId, useRef } from "react"

import { Button } from "@cortex/ui"

export interface DeleteConfirmationProps {
  conversationTitle: string
  onCancel: () => void
  onConfirm: () => void
}

export function DeleteConfirmation({
  conversationTitle,
  onCancel,
  onConfirm,
}: DeleteConfirmationProps) {
  const id = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  // The safe answer has the focus, so a stray Enter deletes nothing.
  useEffect(() => cancelRef.current?.focus(), [])

  return (
    <div
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault()
          onCancel()
        }
      }}
      className="rounded-xl border border-destructive bg-card px-3.5 py-3 text-sm"
    >
      <p id={`${id}-title`} className="font-semibold">
        Delete conversation?
      </p>
      <p id={`${id}-text`} className="mt-0.5 break-words text-xs text-muted-foreground">
        <span className="text-foreground">{conversationTitle}</span> and its messages will be
        removed. This can't be undone.
      </p>
      <div className="mt-2.5 flex gap-2">
        <Button ref={cancelRef} variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="destructive" size="sm" onClick={onConfirm}>
          Delete
        </Button>
      </div>
    </div>
  )
}
