/**
 * Status filter, name search and sort above the documents table. The list API has no search
 * and no sort, so the page narrows the loaded documents itself.
 */

"use client"

import type { ReactNode } from "react"

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Icon,
  Input,
  cn,
} from "@cortex/ui"

import type { DocumentSort, DocumentStatusFilter } from "@/lib/documents/filter"

const STATUS_LABEL: Record<DocumentStatusFilter, string> = {
  all: "All",
  indexed: "Indexed",
  processing: "Processing",
  failed: "Failed",
}

const SORT_LABEL: Record<DocumentSort, string> = {
  newest: "Newest first",
  oldest: "Oldest first",
  name: "Name A–Z",
}

export interface DocumentToolbarProps {
  query: string
  onQueryChange: (query: string) => void
  status: DocumentStatusFilter
  onStatusChange: (status: DocumentStatusFilter) => void
  /** Number of loaded documents per filter. */
  counts: Record<DocumentStatusFilter, number>
  sort: DocumentSort
  onSortChange: (sort: DocumentSort) => void
}

export function DocumentToolbar({
  query,
  onQueryChange,
  status,
  onStatusChange,
  counts,
  sort,
  onSortChange,
}: DocumentToolbarProps): ReactNode {
  return (
    <div className="flex flex-col gap-x-6 gap-y-3 border-b border-foreground lg:flex-row-reverse lg:items-end lg:justify-between">
      <div className="flex items-center gap-2 lg:pb-2">
        <Input
          type="search"
          prefix={<Icon name="Search" size="sm" tone="muted" />}
          placeholder="Search by name"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          aria-label="Search documents"
          className="h-9 min-w-0 flex-1 lg:w-64 lg:flex-none"
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" aria-label={`Sort documents: ${SORT_LABEL[sort]}`}>
              {SORT_LABEL[sort]}
              <Icon name="ChevronDown" tone="muted" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuRadioGroup
              value={sort}
              onValueChange={(v) => onSortChange(v as DocumentSort)}
            >
              {Object.entries(SORT_LABEL).map(([value, label]) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Looks like tabs, but filters one list: toggle buttons, not a tablist. */}
      <fieldset className="-mb-px flex min-w-0 items-center gap-5 overflow-x-auto overflow-y-hidden">
        <legend className="sr-only">Filter by status</legend>
        {(Object.keys(STATUS_LABEL) as DocumentStatusFilter[]).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => onStatusChange(value)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 py-2.5 text-sm font-medium transition-colors duration-fast [@media(pointer:coarse)]:min-h-11",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              status === value
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {STATUS_LABEL[value]}
            <span
              className={cn(
                "tabular text-xs font-normal",
                value === "failed" && counts.failed > 0 ? "text-error" : "text-faint",
              )}
            >
              {counts[value]}
            </span>
          </button>
        ))}
      </fieldset>
    </div>
  )
}
