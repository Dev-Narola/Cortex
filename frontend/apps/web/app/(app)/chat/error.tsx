"use client"

import { useEffect } from "react"

import { ChatErrorState } from "@/components/chat/ChatErrorState"

/** Catches what goes wrong while a conversation is drawn. Failed requests are handled on the page. */
export default function ChatError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error("[chat/error.tsx]", error), [error])
  return (
    <div className="px-4 pt-8 sm:px-8">
      <ChatErrorState onRetry={reset} message="Try again, or open another conversation." />
    </div>
  )
}
