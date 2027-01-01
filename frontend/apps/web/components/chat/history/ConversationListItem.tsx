/** One conversation in the list: a link, a form while it is renamed, a question before it is deleted. */

import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import { cn } from "@cortex/ui"

import { formatRelative } from "@/lib/utils/format"
import type { Conversation } from "@/types/conversation"

import { ConversationActionMenu } from "./ConversationActionMenu"
import { DeleteConfirmation } from "./DeleteConfirmation"
import { InlineRename } from "./InlineRename"

export interface ConversationListItemProps {
  conversation: Conversation
  activeConversationId: string | null
  isRenaming?: boolean
  renameError?: string | null
  onRenameSubmit?: (title: string) => void
  onDeleteConfirm?: () => void
}

export function ConversationListItem({
  conversation,
  activeConversationId,
  isRenaming = false,
  renameError,
  onRenameSubmit,
  onDeleteConfirm,
}: ConversationListItemProps) {
  const [mode, setMode] = useState<"normal" | "renaming" | "deleting">("normal")
  // The form or question that had the focus is gone: give it back to the menu button.
  const row = useRef<HTMLLIElement>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (mode === "normal" && wasOpen.current) row.current?.querySelector("button")?.focus()
    wasOpen.current = mode !== "normal"
  }, [mode])
  const isActive = conversation.id === activeConversationId

  if (mode === "renaming") {
    return (
      <li data-mode="renaming">
        <InlineRename
          initialTitle={conversation.title}
          isSaving={isRenaming}
          onSubmit={(title) => {
            onRenameSubmit?.(title)
            setMode("normal")
          }}
          onCancel={() => setMode("normal")}
        />
      </li>
    )
  }

  if (mode === "deleting") {
    return (
      <li data-mode="deleting">
        <DeleteConfirmation
          conversationTitle={conversation.title}
          onCancel={() => setMode("normal")}
          onConfirm={() => onDeleteConfirm?.()}
        />
      </li>
    )
  }

  return (
    <li ref={row} data-mode="normal" className="group relative">
      <Link
        href={`/chat/${encodeURIComponent(conversation.id)}` as never}
        aria-current={isActive ? "page" : undefined}
        data-active={isActive}
        data-conversation-id={conversation.id}
        title={conversation.title}
        className={cn(
          "block rounded-md py-1.5 pr-9 pl-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isActive ? "bg-brand-soft" : "hover:bg-muted",
        )}
      >
        <span
          data-conversation-title
          className={cn("block truncate text-sm", isActive ? "font-medium text-brand-ink" : "")}
        >
          {conversation.title}
        </span>
        <span className="block text-xs text-faint">{formatRelative(conversation.updatedAt)}</span>
        {renameError ? (
          <span role="alert" className="block text-xs text-destructive">
            Couldn't rename. {renameError}
          </span>
        ) : null}
      </Link>
      <div className="absolute top-1.5 right-1">
        <ConversationActionMenu
          onRename={() => setMode("renaming")}
          onDelete={() => setMode("deleting")}
        />
      </div>
    </li>
  )
}
