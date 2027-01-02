import type { ReactNode } from "react"

import { Aura, LogoMark, Rings, cn } from "@cortex/ui"

import { highlight } from "@/components/search/highlight"

import { SiteSection } from "./site-section"

const FEATURES: ReadonlyArray<{
  name: string
  text: string
  picture: ReactNode
  isWide?: boolean
}> = [
  {
    name: "Search",
    text: "Find the passages that use your words, and the ones that say the same in other words. You read the passage itself, with the matching words marked.",
    picture: <SearchPicture />,
    isWide: true,
  },
  {
    name: "Questions with sources",
    text: "Ask in plain language, and ask again: a follow-up question knows what was said before. When your documents do not hold the answer, Cortex is told to say so.",
    picture: <QuestionPicture />,
  },
  {
    name: "Knowledge graph",
    text: "See which people, projects and technologies your documents name, and how they are connected. Cortex reads the first 30 passages of each document for this.",
    picture: <GraphPicture />,
  },
  {
    name: "Agents",
    text: "An agent is a saved instruction that searches your documents in several steps before it answers. It stops after 60 seconds or 20 searches at the latest, and every step is kept.",
    picture: <AgentPicture />,
    isWide: true,
  },
]

export function Features() {
  return (
    <SiteSection
      id="features"
      title="What you can do"
      description="Five ways to use the same documents, each with a small example."
    >
      <div className="grid gap-5 lg:grid-cols-3">
        {FEATURES.map((f) => (
          <div
            key={f.name}
            className={cn(
              "glass reveal flex min-w-0 flex-col justify-between gap-8 rounded-2xl p-5 sm:p-7",
              f.isWide && "lg:col-span-2",
            )}
          >
            <div>
              <h3 className="text-2xl tracking-[-0.03em]">{f.name}</h3>
              <p className="mt-2 max-w-[60ch] text-muted-foreground">{f.text}</p>
            </div>
            <div className="min-w-0">{f.picture}</div>
          </div>
        ))}
        <Aura
          tone="rose"
          className="reveal grid items-center gap-5 p-5 text-aura-ink sm:p-7 lg:col-span-3 lg:grid-cols-[minmax(0,5fr)_10rem_minmax(0,7fr)]"
        >
          <div className="rounded-xl bg-aura-paper/85 p-5">
            <h3 className="text-2xl tracking-[-0.03em]">MCP server</h3>
            <p className="mt-2">
              Eight tools for AI clients that speak the Model Context Protocol. An assistant can
              search the same documents, with an API key that you can limit to reading.
            </p>
          </div>
          <Rings className="mx-auto w-40 text-aura-paper" />
          <pre className="whitespace-pre-wrap break-words rounded-xl bg-aura-paper/85 p-5 font-mono text-[0.8125rem] leading-relaxed">
            {MCP_CONFIG}
          </pre>
        </Aura>
      </div>
    </SiteSection>
  )
}

const QUERY = "scanned PDF"

/** The second result shares no word with the query: it was found by meaning. */
const RESULTS = [
  {
    document: "Upload Notes.md",
    passage: 3,
    text: "A scanned PDF has no text, so it fails with a message that says so.",
  },
  {
    document: "Known Limits.md",
    passage: 1,
    text: "There is no OCR. Words in a picture of a page cannot be found.",
  },
]

function SearchPicture() {
  return (
    <>
      <p className="rounded-full bg-glass-strong px-5 py-3">{QUERY}</p>
      <ol className="mt-3 grid gap-3 sm:grid-cols-2">
        {RESULTS.map((r) => (
          <li key={r.document} className="rounded-xl bg-glass-strong p-4">
            <p className="text-sm">
              <span className="font-medium">{r.document}</span>{" "}
              <span className="text-xs text-faint">Passage {r.passage}</span>
            </p>
            <p className="mt-1 font-serif text-base leading-[1.6]">{highlight(r.text, QUERY)}</p>
          </li>
        ))}
      </ol>
    </>
  )
}

function QuestionPicture() {
  return (
    <>
      <p className="ml-auto w-fit rounded-[1.5rem] rounded-br-md bg-primary px-5 py-3 text-primary-foreground">
        How many holidays do we get?
      </p>
      <p className="mt-4 text-base">
        The sources do not say how many holidays you get. They cover the setup of the server and how
        documents are read.
      </p>
    </>
  )
}

const NODES = [
  { name: "Cortex", type: "Project", x: 100, y: 100, color: "green", isLeft: true },
  { name: "PostgreSQL", type: "Technology", x: 245, y: 32, color: "orange" },
  { name: "Redis", type: "Technology", x: 245, y: 168, color: "orange" },
]

const EDGES = [
  { label: "uses", x: 164, y: 54, d: "M100 100 L245 32" },
  { label: "uses", x: 164, y: 156, d: "M100 100 L245 168" },
]

function GraphPicture() {
  return (
    <svg
      viewBox="0 0 360 200"
      role="img"
      aria-label="Part of a graph: the project Cortex uses the technologies PostgreSQL and Redis."
      className="w-full max-w-[28rem]"
    >
      <defs>
        {["green", "orange"].map((color) => (
          <radialGradient key={color} id={`ball-${color}`} cx="0.35" cy="0.28" r="0.8">
            <stop offset="0" stopColor="var(--aura-paper)" />
            <stop offset="0.35" stopColor={`var(--aura-${color}-glow)`} />
            <stop offset="1" stopColor={`var(--aura-${color}-core)`} />
          </radialGradient>
        ))}
      </defs>
      {EDGES.map((e) => (
        <g key={e.d}>
          <path
            d={e.d}
            strokeDasharray="0.1 6"
            strokeWidth="2.5"
            strokeLinecap="round"
            className="stroke-border-strong"
          />
          <text x={e.x} y={e.y} textAnchor="middle" className="fill-muted-foreground text-[13px]">
            {e.label}
          </text>
        </g>
      ))}
      {NODES.map((n) => (
        <g key={n.name}>
          <circle
            cx={n.x}
            cy={n.y}
            r="16"
            fill={`url(#ball-${n.color})`}
            className="origin-center animate-breathe [transform-box:fill-box]"
          />
          <text
            x={n.isLeft ? n.x - 24 : n.x + 24}
            y={n.y + 1}
            textAnchor={n.isLeft ? "end" : "start"}
            className="fill-foreground text-[14px] font-medium"
          >
            {n.name}
          </text>
          <text
            x={n.isLeft ? n.x - 24 : n.x + 24}
            y={n.y + 17}
            textAnchor={n.isLeft ? "end" : "start"}
            className="fill-muted-foreground text-[13px]"
          >
            {n.type}
          </text>
        </g>
      ))}
    </svg>
  )
}

const SEARCHES = ["file size limit", "web page limits"]

function AgentPicture() {
  return (
    <>
      <p className="flex items-center gap-3 font-medium">
        <LogoMark isThinking className="h-7" />
        Compare the limits for files and for web pages.
      </p>
      <ol className="mt-4 flex flex-col gap-2">
        {SEARCHES.map((query, i) => (
          <li
            key={query}
            className="flex flex-wrap items-baseline gap-x-3 rounded-xl bg-glass-strong px-4 py-2.5"
          >
            <span className="tabular text-sm text-faint">{i + 1}</span>
            <code className="font-mono text-sm">search_documents</code>
            <span>{query}</span>
          </li>
        ))}
        <li className="flex items-baseline gap-x-3 rounded-xl bg-glass-strong px-4 py-2.5">
          <span className="tabular text-sm text-faint">3</span>
          <span>Both stop at 10 MB. A web page must also load within 10 seconds.</span>
        </li>
      </ol>
    </>
  )
}

const MCP_CONFIG = `{
  "mcpServers": {
    "cortex": {
      "type": "http",
      "url": "https://<your-server>/api/v1/mcp",
      "headers": { "X-API-Key": "ctx_..." }
    }
  }
}`
