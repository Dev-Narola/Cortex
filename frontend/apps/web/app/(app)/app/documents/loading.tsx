import { PageHeader } from "@cortex/ui"

import { DocumentsTableSkeleton } from "@/components/documents/DocumentsTable"

export default function DocumentsLoading() {
  return (
    <div className="flex flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title="Documents"
        description="Cortex answers from the documents in this list, as soon as they are indexed."
      />
      <DocumentsTableSkeleton />
    </div>
  )
}
