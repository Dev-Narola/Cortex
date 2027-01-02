/** The conversations of the user, newest first. */

import type { ReactNode } from "react"

import { Button, Skeleton } from "@cortex/ui"

import type { Conversation } from "@/types/conversation"
import { ConversationListItem } from "./ConversationListItem"

export interface ConversationListItemRowProps {
  isRenaming: boolean
  renameError: string | null
  onRenameSubmit: (title: string) => void
  onDeleteConfirm: () => void
}

export interface ConversationListProps {
  conversations: Conversation[] | undefined
  isLoading: boolean
  error: Error | null
  activeConversationId: string | null
  onRetry: () => void
  onStartConversation: () => void
  itemPropsById?: Map<string, ConversationListItemRowProps>
}

const SKELETON_ROWS = 6

export function ConversationList({
  conversations,
  isLoading,
  error,
  activeConversationId,
  onRetry,
  onStartConversation,
  itemPropsById,
}: ConversationListProps): ReactNode {
  if (isLoading) {
    return (
      <output
        aria-busy="true"
        aria-label="Loading conversations"
        data-conversation-list="loading"
        className="flex flex-col gap-4 px-5 py-3"
      >
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static, identical placeholders
          <Skeleton key={i} data-skeleton-row size="h-4 w-4/5" />
        ))}
      </output>
    )
  }

  if (error) {
    return (
      <div role="alert" data-conversation-list="error" className="px-5 py-3 text-sm">
        <p className="font-semibold">Couldn't load conversations</p>
        <p className="mt-0.5 mb-3 text-muted-foreground">
          {error.message || "Check your connection and try again."}
        </p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    )
  }

  if (!conversations || conversations.length === 0) {
    return (
      <output data-conversation-list="empty" className="block px-5 py-3 text-sm">
        <span className="block font-semibold">No conversations yet</span>
        <span className="mt-0.5 mb-3 block text-muted-foreground">
          Your questions and their answers are kept here.
        </span>
        <Button variant="outline" size="sm" onClick={onStartConversation}>
          Start a conversation
        </Button>
      </output>
    )
  }

  return (
    <ul data-conversation-list="ready" className="flex flex-col gap-0.5 px-2.5 pb-3">
      {conversations.map((c) => {
        const rowProps = itemPropsById?.get(c.id)
        return (
          <ConversationListItem
            key={c.id}
            conversation={c}
            activeConversationId={activeConversationId}
            isRenaming={rowProps?.isRenaming ?? false}
            renameError={rowProps?.renameError ?? null}
            onRenameSubmit={rowProps?.onRenameSubmit}
            onDeleteConfirm={rowProps?.onDeleteConfirm}
          />
        )
      })}
    </ul>
  )
}
