import { SiteSection } from "./site-section"

/** The numbers are the defaults in Cortex/src/core/config.py and the worker's chunking. */
const STEPS = [
  {
    name: "Upload",
    text: "PDF, DOCX, TXT or MD, up to 10 MB, or the address of a web page.",
  },
  {
    name: "Split",
    text: "Each document is cut along its headings into passages of up to 1,000 tokens.",
  },
  {
    name: "Search",
    text: "A question finds 50 passages by words and 50 by meaning. The two lists are merged by rank.",
  },
  {
    name: "Rerank",
    text: "A language model reads the best 10, scores them, and keeps 5.",
  },
  {
    name: "Answer",
    text: "The model may use only those 5, and puts a number behind what it took from each.",
  },
] as const

export function HowItWorks() {
  return (
    <SiteSection id="how-it-works" title="How it works">
      <ol className="divide-y divide-divider lg:grid lg:grid-cols-5 lg:gap-8 lg:divide-y-0">
        {STEPS.map((step, i) => (
          <li
            key={step.name}
            className="grid grid-cols-[2.5rem_minmax(0,1fr)] py-5 first:pt-0 lg:block lg:py-0"
          >
            <span aria-hidden className="tabular text-2xl leading-7 text-faint">
              {i + 1}
            </span>
            <div className="lg:mt-3">
              <h3 className="text-base font-semibold leading-7">{step.name}</h3>
              <p className="mt-1 text-base text-muted-foreground">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </SiteSection>
  )
}
