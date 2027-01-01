import { Skeleton, Spinner } from "@cortex/ui"

export default function GraphLoading() {
  return (
    <section
      aria-busy
      aria-label="Loading knowledge graph"
      className="relative h-full min-h-[28rem]"
    >
      <Skeleton
        size="h-10"
        className="absolute left-4 right-4 top-4 sm:left-6 sm:right-auto sm:w-80"
      />
      <output className="flex h-full items-center justify-center gap-3 text-sm text-muted-foreground">
        <Spinner size="sm" />
        Loading the graph…
      </output>
    </section>
  )
}
