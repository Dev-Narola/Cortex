/** An example answer with its sources beside it. A number in the text shows the passage it stands for. */

"use client"

import { useId, useState } from "react"

import { SourceMark, cn } from "@cortex/ui"

import { EXAMPLES, type ExampleStatement } from "./examples"

export function Specimen() {
  const id = useId()
  const [example, setExample] = useState(EXAMPLES[0])
  // null until the reader does something: the first pass of the marker is slow.
  const [chosen, setChosen] = useState<number | null>(null)
  const open = chosen ?? 1

  return (
    <section
      id="example"
      aria-label="Example answer"
      className="scroll-mt-6 border-t border-foreground pt-3"
    >
      <p className="text-xs text-faint">Example. The text is prepared, nothing is sent.</p>

      <p className="mt-4 rounded-md bg-background-2 px-4 py-3 text-base font-medium">
        {example.question}
      </p>

      <div className="mt-6 grid gap-x-10 gap-y-6 xl:grid-cols-[minmax(0,1fr)_18rem] xl:grid-rows-[auto_1fr]">
        <p aria-live="polite" className="text-base leading-7">
          {example.statements.map((s, i) => {
            const n = i + 1
            return (
              <span key={s.text}>
                {s.text}{" "}
                <button
                  type="button"
                  aria-label={`Source ${n}: ${s.document}`}
                  aria-describedby={`${id}-${n}`}
                  aria-pressed={open === n}
                  onClick={() => setChosen(n)}
                  onFocus={() => setChosen(n)}
                  onMouseEnter={() => setChosen(n)}
                  className="relative mr-1 inline-flex cursor-pointer rounded-sm align-[0.1em] outline-offset-1 before:absolute before:-inset-[0.8125rem] aria-pressed:outline-2 aria-pressed:outline-foreground aria-pressed:focus-visible:outline-ring"
                >
                  <SourceMark n={n} />
                </button>{" "}
              </span>
            )
          })}
        </p>

        {/* Below xl the passages share one cell, so the page does not jump when another one shows. */}
        <ol
          aria-label="Sources"
          className="grid xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:flex xl:flex-col xl:gap-5"
        >
          {example.statements.map((s, i) => (
            <Source
              key={s.text}
              id={`${id}-${i + 1}`}
              n={i + 1}
              source={s}
              isOpen={open === i + 1}
              isFirstPass={chosen === null}
            />
          ))}
        </ol>

        <div className="border-t border-border pt-3">
          <p id={`${id}-more`} className="text-xs text-faint">
            Pick a question
          </p>
          <ul aria-labelledby={`${id}-more`} className="mt-1 divide-y divide-divider">
            {EXAMPLES.map((e) => (
              <li key={e.question}>
                <button
                  type="button"
                  aria-pressed={e === example}
                  onClick={() => {
                    setExample(e)
                    setChosen(1)
                  }}
                  className="flex min-h-11 w-full cursor-pointer items-center px-2 text-left text-sm text-brand-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-brand-soft aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:no-underline"
                >
                  {e.question}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

function Source({
  id,
  n,
  source,
  isOpen,
  isFirstPass,
}: {
  id: string
  n: number
  source: ExampleStatement
  isOpen: boolean
  isFirstPass: boolean
}) {
  const [before, after] = source.excerpt.split(source.proof)
  return (
    <li
      id={id}
      className={cn(
        "col-start-1 row-start-1 border-t border-border pt-2.5 xl:visible",
        !isOpen && "invisible",
      )}
    >
      <p className="flex items-start gap-2 text-[0.8125rem] leading-5">
        <SourceMark n={n} className="mt-px" />
        <span className="min-w-0">
          <span className="block break-words font-medium">{source.document}</span>
          <span className="text-xs text-faint">Passage {source.passage}</span>
        </span>
      </p>
      <blockquote
        className={cn(
          "mt-2 font-serif text-[0.9375rem] leading-[1.6]",
          isOpen ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {before}
        {/* A flat image instead of `marker`: its width can grow from line to line, like a pen. */}
        <mark
          className={cn(
            "-mx-[0.15em] bg-transparent bg-[linear-gradient(var(--mark-soft),var(--mark-soft))] bg-no-repeat px-[0.15em] text-inherit",
            isOpen
              ? "bg-[length:100%_100%] transition-[background-size] ease-in-out starting:bg-[length:0%_100%]"
              : "bg-[length:0%_100%]",
            isFirstPass ? "delay-500 duration-[1400ms]" : "duration-500",
          )}
        >
          {source.proof}
        </mark>
        {after}
      </blockquote>
    </li>
  )
}
