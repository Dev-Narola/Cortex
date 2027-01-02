/** The conversation could not be loaded. The others stay within reach. */

import { ErrorState } from "@cortex/ui"

import { ConversationHeader } from "./ConversationHeader"

export function ChatErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  return (
    <>
      <ConversationHeader title="Conversation" />
      <div className="px-4 pt-8 sm:px-8">
        <ErrorState
          title="We couldn't load this conversation"
          description={message ?? "Check your connection and try again."}
          retryLabel="Try again"
          onRetry={onRetry}
        />
      </div>
    </>
  )
}
