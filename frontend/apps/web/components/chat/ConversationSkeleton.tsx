import { Skeleton } from "@cortex/ui"

/** Two turns in outline while a conversation loads. */
export function ConversationSkeleton() {
  return (
    <output
      aria-busy="true"
      aria-label="Loading conversation"
      className="block flex-1 overflow-hidden px-4 sm:px-8"
    >
      {[0, 1].map((i) => (
        <span key={i} className="mx-auto mt-8 block max-w-[62.5rem] border-t border-border pt-3">
          <Skeleton size="h-6 w-2/3 max-w-md" />
          <Skeleton size="mt-4 h-4 w-full max-w-2xl" />
          <Skeleton size="mt-2 h-4 w-11/12 max-w-2xl" />
          <Skeleton size="mt-2 h-4 w-1/2 max-w-2xl" />
        </span>
      ))}
    </output>
  )
}
