import type { ReactNode } from "react"

import { highlight } from "@/components/search/highlight"

import { SiteSection } from "./site-section"

const FEATURES: ReadonlyArray<{ name: string; text: string; picture: ReactNode }> = [
  {
    name: "Search",
    text: "Find the passages that use your words, and the ones that say the same in other words. You read the passage itself, with the matching words marked.",
    picture: <SearchPicture />,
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
  },
  {
    name: "MCP server",
    text: "Eight tools for AI clients that speak the Model Context Protocol. An assistant can search the same documents, with an API key that you can limit to reading.",
    picture: <McpPicture />,
  },
]

export function Features() {
  return (
    <SiteSection
      id="features"
      title="What you can do"
      description="Five ways to use the same documents, each with a small example."
    >
      <div className="divide-y divide-border border-t border-border">
        {FEATURES.map((f) => (
          <div
            key={f.name}
            className="grid gap-6 py-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16"
          >
            <div>
              <h3 className="text-lg font-semibold">{f.name}</h3>
              <p className="mt-2 max-w-[60ch] text-base text-muted-foreground">{f.text}</p>
            </div>
            <div className="min-w-0 max-w-[40rem]">{f.picture}</div>
          </div>
        ))}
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
      <p className="rounded-md border border-input px-3 py-2 text-base">{QUERY}</p>
      <ol className="mt-2 divide-y divide-divider">
        {RESULTS.map((r) => (
          <li key={r.document} className="py-3">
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
      <p className="rounded-md bg-background-2 px-4 py-3 text-base font-medium">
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
  { name: "Cortex", type: "Project", x: 60, y: 100, color: "fill-chart-1" },
  { name: "PostgreSQL", type: "Technology", x: 245, y: 32, color: "fill-chart-2" },
  { name: "Redis", type: "Technology", x: 245, y: 168, color: "fill-chart-2" },
]

const EDGES = [
  { label: "uses", x: 146, y: 52, d: "M60 100 L245 32" },
  { label: "uses", x: 146, y: 158, d: "M60 100 L245 168" },
]

function GraphPicture() {
  return (
    <svg
      viewBox="0 0 360 200"
      role="img"
      aria-label="Part of a graph: the project Cortex uses the technologies PostgreSQL and Redis."
      className="w-full max-w-[28rem]"
    >
      {EDGES.map((e) => (
        <g key={e.d}>
          <path d={e.d} className="stroke-border-strong" />
          <text x={e.x} y={e.y} textAnchor="middle" className="fill-muted-foreground text-[13px]">
            {e.label}
          </text>
        </g>
      ))}
      {NODES.map((n) => (
        <g key={n.name}>
          <circle cx={n.x} cy={n.y} r="9" className={n.color} />
          <text x={n.x + 16} y={n.y + 1} className="fill-foreground text-[14px] font-medium">
            {n.name}
          </text>
          <text x={n.x + 16} y={n.y + 17} className="fill-muted-foreground text-[13px]">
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
      <p className="text-base font-medium">Compare the limits for files and for web pages.</p>
      <ol className="mt-3 divide-y divide-divider border-y border-divider text-base">
        {SEARCHES.map((query, i) => (
          <li key={query} className="flex flex-wrap items-baseline gap-x-3 py-2.5">
            <span className="tabular text-sm text-faint">{i + 1}</span>
            <code className="font-mono text-sm">search_documents</code>
            <span>{query}</span>
          </li>
        ))}
        <li className="flex items-baseline gap-x-3 py-2.5">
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

function McpPicture() {
  return (
    <pre className="whitespace-pre-wrap break-words rounded-md bg-background-2 p-4 font-mono text-[0.8125rem] leading-relaxed">
      {MCP_CONFIG}
    </pre>
  )
}
