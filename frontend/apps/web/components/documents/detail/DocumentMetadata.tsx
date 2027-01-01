/** The facts the API returns for one document, as a definition list. */

import type { ReactNode } from "react"

import { formatDateTime } from "@/lib/utils/format"
import type { Document } from "@/services/documents"

import { fileType } from "../format"

export interface DocumentMetadataProps {
  document: Document
  /** Stands behind the id, such as a button that copies it. */
  idAction?: ReactNode
}

const ROW = "grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-4 py-2.5"

export function DocumentMetadata({ document, idAction }: DocumentMetadataProps): ReactNode {
  return (
    <dl className="divide-y divide-divider border-t border-foreground text-sm [&_dt]:text-muted-foreground">
      <div className={ROW}>
        <dt>Type</dt>
        <dd title={document.mime_type}>{fileType(document.mime_type)}</dd>
      </div>
      <div className={ROW}>
        <dt>Added</dt>
        <dd className="tabular">{formatDateTime(document.created_at)}</dd>
      </div>
      <div className={ROW}>
        <dt>ID</dt>
        <dd className="flex items-center gap-2">
          <span className="min-w-0 break-all font-mono text-xs">{document.id}</span>
          {idAction}
        </dd>
      </div>
    </dl>
  )
}
