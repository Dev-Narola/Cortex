/** Colours and states of nodes and edges, the same in the 2D and the 3D view. */

"use client"

import { useSyncExternalStore } from "react"

import type { GraphData, GraphNodeState } from "./types"

/** A colour variable from tokens.css. */
export type ColorToken = `--${string}`

// Eight entity types share six colours, so the types of a pair are close in meaning.
const TYPE_TOKEN: Record<string, ColorToken> = {
  person: "--chart-6",
  organization: "--chart-4",
  technology: "--chart-2",
  product: "--chart-2",
  project: "--chart-3",
  location: "--chart-1",
  concept: "--chart-5",
  document: "--chart-5",
}

export function typeToken(type: string): ColorToken {
  return TYPE_TOKEN[type.toLowerCase()] ?? "--chart-5"
}

export function nodeToken(state: GraphNodeState, type: string): ColorToken {
  // Ink, because every other colour stands for a type.
  return state === "selected" || state === "traced" ? "--foreground" : typeToken(type)
}

export function edgeToken(active: boolean): ColorToken {
  return active ? "--primary" : "--border-strong"
}

export const DIMMED_OPACITY = 0.35

/** Keeps a name readable where a line passes behind it. */
export const LABEL_HALO =
  "[text-shadow:0_0_2px_var(--background),0_0_2px_var(--background),0_0_3px_var(--background)]"

/** A traced relation wins over the selected entity; what is not connected to either is dimmed. */
export function nodeStates(
  { nodes, edges }: GraphData,
  selectedId: string | null,
  activeEdgeId?: string | null,
): Map<string, GraphNodeState> {
  const traced = edges.find((e) => e.id === activeEdgeId)
  const connected = new Set(
    edges.flatMap((e) =>
      e.source === selectedId ? [e.target] : e.target === selectedId ? [e.source] : [],
    ),
  )
  const stateOf = (id: string): GraphNodeState => {
    if (id === traced?.source || id === traced?.target) return "traced"
    if (id === selectedId) return "selected"
    if (traced) return "dimmed"
    return selectedId === null || connected.has(id) ? "default" : "dimmed"
  }
  return new Map(nodes.map((n) => [n.id, stateOf(n.id)]))
}

const TOKENS: readonly ColorToken[] = [
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-4",
  "--chart-5",
  "--chart-6",
  "--foreground",
  "--primary",
  "--border-strong",
]

function subscribeToTheme(onChange: () => void) {
  // The theme is a class on <html>.
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
  return () => observer.disconnect()
}

function readTokens(): string {
  const style = getComputedStyle(document.documentElement)
  return TOKENS.map((t) => style.getPropertyValue(t).trim()).join("|")
}

/** The values of the tokens in the current theme. WebGL cannot read CSS variables. */
export function useTokenValues(): (token: ColorToken) => string {
  const values = useSyncExternalStore(subscribeToTheme, readTokens, () => "").split("|")
  return (token) => values[TOKENS.indexOf(token)] ?? ""
}
