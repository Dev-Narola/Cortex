/** An answer with its sources beside it. A number in the text opens the passage it stands for. */

"use client"

import { type ReactNode, useId, useState } from "react"

import { Button, SourceMark, cn } from "@cortex/ui"

import { useDocumentSelectionStore } from "@/components/documents/DocumentSelectionStore"
import type { Citation } from "@/types/citation"

import { MarkdownMessage } from "./MarkdownMessage"

export interface AnswerProps {
  content: string
  citations: ReadonlyArray<Citation>
  /** Still being written. */
  isActive?: boolean
  /** What stands below the text, such as Copy. */
  children?: ReactNode
}

export function Answer({ content, citations, isActive = false, children }: AnswerProps) {
  const id = useId()
  const [open, setOpen] = useState<number | null>(null)

  function show(index: number) {
    setOpen(index)
    // On a narrow screen the sources stand below the text.
    document.getElementById(`${id}-${index}`)?.scrollIntoView({ block: "nearest" })
  }

  return (
    <div className="grid grid-cols-1 gap-x-10 gap-y-6 @3xl:grid-cols-[minmax(0,1fr)_15rem] @5xl:grid-cols-[minmax(0,42rem)_18rem]">
      <div className="min-w-0 max-w-[42rem]">
        <MarkdownMessage content={content} citations={citations} open={open} onOpen={show} />
        {isActive ? (
          <span
            aria-hidden
            className="mt-1 inline-block h-[1.1em] w-[3px] animate-caret bg-primary align-text-bottom"
          />
        ) : null}
        {children}
      </div>
      {citations.length > 0 ? (
        <aside aria-label="Sources">
          <ol className="flex flex-col gap-4">
            {citations.map((c) => (
              <Source
                key={c.chunkId}
                id={`${id}-${c.index}`}
                citation={c}
                isOpen={open === c.index}
                onToggle={() => setOpen(open === c.index ? null : c.index)}
              />
            ))}
          </ol>
        </aside>
      ) : null}
    </div>
  )
}

function Source({
  id,
  citation,
  isOpen,
  onToggle,
}: {
  id: string
  citation: Citation
  isOpen: boolean
  onToggle: () => void
}) {
  return (
    <li id={id} className="scroll-m-4 border-t border-border pt-2.5">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={`${id}-text`}
        className="flex w-full cursor-pointer items-start gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <SourceMark n={citation.index} className="mt-px" />
        <span className="min-w-0 text-[0.8125rem] leading-5">
          <span className="line-clamp-2 break-words font-medium text-foreground">
            {citation.documentTitle}
          </span>
          <span className="text-xs text-faint">Passage {citation.chunkIndex + 1}</span>
        </span>
      </button>
      <div id={`${id}-text`} className="mt-1.5">
        {citation.excerpt ? (
          <blockquote
            className={cn(
              "break-words font-serif text-[0.8125rem] leading-[1.6] text-muted-foreground",
              isOpen ? "text-foreground" : "line-clamp-3",
            )}
          >
            <span className={isOpen ? "marker" : undefined}>{citation.excerpt}</span>
          </blockquote>
        ) : (
          <p className="text-xs text-muted-foreground">The passage is no longer available.</p>
        )}
        {isOpen ? (
          <Button
            variant="link"
            size="sm"
            className="mt-1 h-7 px-0"
            onClick={() => useDocumentSelectionStore.getState().openDetail(citation.documentId)}
          >
            Open document
          </Button>
        ) : null}
      </div>
    </li>
  )
}
