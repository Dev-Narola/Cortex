/**
 * The Markdown of an answer. Raw HTML from the model is not rendered. A source marker such as
 * [1] becomes a button, but only when that source exists.
 */

"use client"

import { type ReactNode, createContext, useContext } from "react"
import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"

import { SourceMark } from "@cortex/ui"

import type { Citation } from "@/types/citation"

// The forms that the backend's evals count too: [1], [Source 1], [1, 2], 【1】 and 【1†L3】.
// Not `[1](link)`, `[1][reference]` or `[1]: definition`. The last group is the punctuation after it.
const MARKER =
  /[[【]\s*((?:source\s*)?\d{1,3}(?:\s*,\s*(?:source\s*)?\d{1,3})*)\s*(?:†[^\]】]*)?[\]】](?!\(|:|\[(?!\d|source))([.,;!?)]*)/gi

/** Turn source markers into `[n](#cite-n)` links, leaving code untouched. */
export function linkCitations(md: string): string {
  return md
    .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replace(MARKER, (_marker, group: string, after: string) => {
            const numbers = group.match(/\d+/g) ?? []
            return numbers
              .map((n, k) => `[${n}${k === numbers.length - 1 ? after : ""}](#cite-${n})`)
              .join("")
          }),
    )
    .join("")
}

interface Sources {
  citations?: ReadonlyArray<Pick<Citation, "index" | "documentTitle">>
  /** The source that is open beside the text. */
  open?: number | null
  onOpen?: (index: number) => void
}

const SourcesContext = createContext<Sources>({})

/** A link, or the button of a source. */
function Anchor({ href, children }: { href?: string; children?: ReactNode }) {
  const { citations = [], open, onOpen } = useContext(SourcesContext)
  const n = href?.startsWith("#cite-") ? Number(href.slice(6)) : null
  if (n !== null) {
    const c = citations.find((x) => x.index === n)
    const after = String(children).replace(/^\d+/, "")
    return (
      // The punctuation after a number must not start the next line.
      <span className="whitespace-nowrap">
        {c ? (
          <button
            type="button"
            onClick={() => onOpen?.(n)}
            aria-label={`Source ${n}: ${c.documentTitle}`}
            aria-pressed={open === n}
            className="relative mx-0.5 inline-flex cursor-pointer rounded-sm align-[0.1em] outline-offset-1 before:absolute before:-inset-2 hover:outline-2 hover:outline-foreground/40 focus-visible:outline-2 focus-visible:outline-ring aria-pressed:outline-2 aria-pressed:outline-foreground"
          >
            <SourceMark n={n} />
          </button>
        ) : (
          <span className="text-faint">[{n}]</span>
        )}
        {after}
      </span>
    )
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-brand-ink underline underline-offset-2"
    >
      {children}
    </a>
  )
}

// Outside the component: a new object on each render would replace the buttons and lose the focus.
const COMPONENTS: Components = {
  a: Anchor,
  pre: ({ children }) => (
    <pre className="my-3 overflow-x-auto rounded-xl bg-background-2 p-3 font-mono text-[0.8125rem] leading-relaxed">
      {children}
    </pre>
  ),
  code: ({ className, children }) => (
    <code className={className ?? "rounded-sm bg-background-2 px-1 py-0.5 font-mono text-[0.88em]"}>
      {children}
    </code>
  ),
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-foreground py-1.5 pr-4 font-semibold">{children}</th>
  ),
  td: ({ children }) => (
    <td className="border-b border-divider py-1.5 pr-4 align-top">{children}</td>
  ),
}

export function MarkdownMessage({ content, ...sources }: Sources & { content: string }) {
  return (
    <div className="md-answer break-words text-base leading-[1.65]">
      <SourcesContext.Provider value={sources}>
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
          {linkCitations(content)}
        </ReactMarkdown>
      </SourcesContext.Provider>
    </div>
  )
}
