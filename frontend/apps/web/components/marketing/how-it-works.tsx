import { Aura, type AuraTone, Badge, DotNumber, cn } from "@cortex/ui"

import { SiteSection } from "./site-section"

interface Step {
  name: string
  number: string
  unit: string
  text: string
  /** The two steps that find and judge the passages stand out in colour. */
  tone?: AuraTone
}

/** The numbers are the defaults in Cortex/src/core/config.py and the worker's chunking. */
const STEPS: ReadonlyArray<Step> = [
  {
    name: "Upload",
    number: "10",
    unit: "MB a file",
    text: "PDF, DOCX, TXT or MD, up to 10 MB, or the address of a web page.",
  },
  {
    name: "Split",
    number: "1,000",
    unit: "tokens a passage",
    text: "Each document is cut along its headings into passages of up to 1,000 tokens.",
  },
  {
    name: "Search",
    number: "50",
    unit: "by words, and 50 by meaning",
    text: "A question finds 50 passages by words and 50 by meaning. The two lists are merged by rank.",
    tone: "green",
  },
  {
    name: "Rerank",
    number: "10",
    unit: "read and scored",
    text: "A language model reads the best 10, scores them, and keeps 5.",
    tone: "orange",
  },
  {
    name: "Answer",
    number: "5",
    unit: "numbered sources",
    text: "The model may use only those 5, and puts a number behind what it took from each.",
  },
]

const CARD = "flex h-full min-h-80 flex-col justify-between gap-6 p-5 sm:p-6"

export function HowItWorks() {
  return (
    <SiteSection id="how-it-works" title="How it works">
      <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-6">
        {STEPS.map((step, i) => {
          const content = (
            <>
              <div
                className={cn("flex items-center justify-between", step.tone && "text-aura-ink")}
              >
                <h3 className="text-lg font-medium tracking-[-0.02em]">{step.name}</h3>
                <span
                  aria-hidden
                  className={cn(
                    "tabular flex h-8 w-8 items-center justify-center rounded-full text-sm",
                    step.tone ? "bg-aura-paper/70" : "bg-glass-strong",
                  )}
                >
                  {i + 1}
                </span>
              </div>
              <div className="flex flex-col items-center gap-4">
                <DotNumber value={step.number} className="h-16" />
                <Badge variant="success">{step.unit}</Badge>
              </div>
              <p
                className={cn(
                  "text-sm",
                  step.tone
                    ? "rounded-xl bg-aura-paper/85 px-3.5 py-2.5 text-aura-ink"
                    : "text-muted-foreground",
                )}
              >
                {step.text}
              </p>
            </>
          )
          return (
            <li
              key={step.name}
              className={cn(
                "reveal",
                i < 3 ? "lg:col-span-2" : "lg:col-span-3",
                i === STEPS.length - 1 && "sm:col-span-2",
              )}
            >
              {step.tone ? (
                <Aura tone={step.tone} className={CARD}>
                  {content}
                </Aura>
              ) : (
                <div className={cn("glass rounded-2xl", CARD)}>{content}</div>
              )}
            </li>
          )
        })}
      </ol>
    </SiteSection>
  )
}
