/** The conversation could not be loaded. */

import { ErrorState } from "@cortex/ui"

export function ChatErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  return (
    <ErrorState
      title="We couldn't load this conversation"
      description={message ?? "Check your connection and try again."}
      retryLabel="Try again"
      onRetry={onRetry}
    />
  )
}
