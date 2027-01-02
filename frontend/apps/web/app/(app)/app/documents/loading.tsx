import { PageHeader } from "@cortex/ui"

import { DocumentsTableSkeleton } from "@/components/documents/DocumentsTable"

export default function DocumentsLoading() {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        title="Documents"
        description="Cortex answers from the documents in this list, as soon as they are indexed."
      />
      <DocumentsTableSkeleton />
    </div>
  )
}
