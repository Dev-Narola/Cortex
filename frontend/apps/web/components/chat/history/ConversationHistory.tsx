/** The list of past conversations, with rename and delete. Used in the side pane and the phone drawer. */

"use client"

import { useParams, useRouter } from "next/navigation"
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Button, Icon, cn, toast } from "@cortex/ui"

import {
  useConversations,
  useDeleteConversation,
  useRenameConversation,
} from "@/hooks/chat/useConversations"
import { toFrontendError } from "@/lib/http/errors"
import type { Conversation } from "@/types/conversation"

import { ConversationList } from "./ConversationList"

const PAGE_SIZE = 50
const MAX_LIMIT = 200

export interface ConversationHistoryProps {
  onNavigate?: () => void
  className?: string
}

function pickNextRouteAfterDelete(
  deletedId: string,
  activeId: string | null,
  remaining: Conversation[],
): { kind: "stay" } | { kind: "navigate"; href: string } {
  if (activeId !== deletedId) return { kind: "stay" }
  const next = remaining[0]
  if (next) {
    return {
      kind: "navigate",
      href: `/chat/${encodeURIComponent(next.id)}`,
    }
  }
  return { kind: "navigate", href: "/chat" }
}

export function ConversationHistory({
  onNavigate,
  className,
}: ConversationHistoryProps): ReactNode {
  const params = useParams<{ conversationId?: string }>()
  const router = useRouter()
  const activeConversationId = params?.conversationId ?? null

  // shortcut: one page of up to 200 (the API's limit), use `offset` when someone has more chats.
  const [limit, setLimit] = useState(PAGE_SIZE)
  const query = useConversations(limit)
  const rename = useRenameConversation()
  const deleteMut = useDeleteConversation()
  const listRef = useRef<HTMLDivElement>(null)
  const [renameErrors, setRenameErrors] = useState<Record<string, string>>({})

  const handleRetry = useCallback(() => {
    void query.refetch()
  }, [query])

  // The conversation is created with its first question, which also becomes its title.
  const startConversation = useCallback(() => {
    onNavigate?.()
    router.push("/chat" as never)
  }, [onNavigate, router])

  const handleRenameSubmit = useCallback(
    (id: string) => async (title: string) => {
      const setError = (error: string) => setRenameErrors((prev) => ({ ...prev, [id]: error }))
      setError("")
      try {
        await rename.mutateAsync({ id, title })
      } catch (err) {
        setError(toFrontendError(err).message)
      }
    },
    [rename],
  )

  const handleDeleteConfirm = useCallback(
    (id: string) => async () => {
      try {
        await deleteMut.mutateAsync(id)
        const remaining = query.data?.items.filter((c) => c.id !== id) ?? []
        const next = pickNextRouteAfterDelete(id, activeConversationId, remaining)
        if (next.kind === "navigate") {
          router.push(next.href as never)
        }
      } catch (err) {
        toast({
          title: "Couldn't delete the conversation",
          description: toFrontendError(err).message,
          variant: "destructive",
        })
      }
    },
    [activeConversationId, deleteMut, query.data, router],
  )

  // Show the open conversation in the list, once it is there.
  const isListed = query.data?.items.some((c) => c.id === activeConversationId)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `isListed` is a trigger
  useEffect(() => {
    if (!listRef.current || !activeConversationId) return
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-conversation-id="${CSS.escape(activeConversationId)}"]`,
    )
    if (!el) return
    el.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [activeConversationId, isListed])

  const itemPropsById = useMemo(() => {
    const map = new Map<
      string,
      {
        isRenaming: boolean
        renameError: string | null
        onRenameSubmit: (title: string) => void
        onDeleteConfirm: () => void
      }
    >()
    const renamingId = rename.isPending ? rename.variables.id : undefined
    for (const c of query.data?.items ?? []) {
      map.set(c.id, {
        isRenaming: renamingId === c.id,
        renameError: renameErrors[c.id] || null,
        onRenameSubmit: handleRenameSubmit(c.id),
        onDeleteConfirm: handleDeleteConfirm(c.id),
      })
    }
    return map
  }, [
    query.data,
    rename.isPending,
    rename.variables,
    renameErrors,
    handleRenameSubmit,
    handleDeleteConfirm,
  ])

  const conversations: Conversation[] | undefined = query.data?.items

  return (
    <aside
      aria-label="Conversation history"
      data-conversation-history
      className={cn("flex h-full min-h-0 flex-col border-r border-border bg-background", className)}
    >
      <div className="flex items-center justify-between gap-2 py-3 pr-3 pl-4">
        <h2 className="text-sm font-semibold">Conversations</h2>
        <Button variant="outline" size="sm" onClick={startConversation}>
          <Icon name="Plus" tone="current" />
          New
        </Button>
      </div>
      <div ref={listRef} data-history-list-scroll className="min-h-0 flex-1 overflow-y-auto">
        <ConversationList
          conversations={conversations}
          isLoading={query.isLoading}
          error={query.isLoadingError ? query.error : null}
          activeConversationId={activeConversationId}
          onRetry={handleRetry}
          onStartConversation={startConversation}
          itemPropsById={itemPropsById}
        />
        {query.data && query.data.total > query.data.items.length && limit < MAX_LIMIT ? (
          <div className="px-3 pt-1 pb-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => setLimit(limit + PAGE_SIZE)}
              disabled={query.isFetching}
            >
              Load more
            </Button>
          </div>
        ) : null}
      </div>
    </aside>
  )
}
