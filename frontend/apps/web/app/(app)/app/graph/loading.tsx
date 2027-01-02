import { Skeleton, Thinking } from "@cortex/ui"

export default function GraphLoading() {
  return (
    <section
      aria-busy
      aria-label="Loading knowledge graph"
      className="glass relative h-full min-h-[28rem] rounded-2xl"
    >
      <Skeleton
        size="h-10"
        className="absolute left-4 right-4 top-4 sm:left-6 sm:right-auto sm:w-80"
      />
      <Thinking className="h-full justify-center">Loading the graph…</Thinking>
    </section>
  )
}
