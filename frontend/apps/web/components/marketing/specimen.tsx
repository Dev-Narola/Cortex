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
      className="glass flex flex-col rounded-2xl p-5 sm:p-8"
    >
      <p className="text-xs text-faint">Example. The text is prepared, nothing is sent.</p>

      <p className="mt-5 self-end rounded-[1.5rem] rounded-br-md bg-primary px-5 py-3 text-lg leading-snug tracking-[-0.01em] text-primary-foreground">
        {example.question}
      </p>

      <div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[1fr_auto]">
        <p
          aria-live="polite"
          className="text-lg leading-8 sm:text-2xl sm:leading-10 sm:tracking-[-0.02em]"
        >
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

        {/* Below lg the passages share one cell, so the page does not jump when another one shows. */}
        <ol
          aria-label="Sources"
          className="grid lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:flex lg:flex-col lg:gap-3"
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

        <div>
          <p id={`${id}-more`} className="text-xs text-faint">
            Pick a question
          </p>
          <ul aria-labelledby={`${id}-more`} className="mt-3 flex flex-wrap gap-2">
            {EXAMPLES.map((e) => (
              <li key={e.question}>
                <button
                  type="button"
                  aria-pressed={e === example}
                  onClick={() => {
                    setExample(e)
                    setChosen(1)
                  }}
                  className="flex min-h-11 cursor-pointer items-center rounded-full bg-glass-strong px-4 py-2 text-left text-sm transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-pressed:bg-primary aria-pressed:text-primary-foreground"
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
        "col-start-1 row-start-1 rounded-xl p-4 transition-colors lg:visible",
        isOpen ? "bg-card shadow-soft" : "invisible bg-glass",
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
