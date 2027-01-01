import { describe, expect, it } from "vitest"

import { EXAMPLES } from "@/components/marketing/examples"

describe("website examples", () => {
  it.each(EXAMPLES.map((e) => [e.question, e] as const))(
    "%s: every statement has its proof inside the quoted passage",
    (_question, { statements }) => {
      expect(statements.length).toBeGreaterThan(0)
      for (const s of statements) {
        // Two parts: the proof stands in the passage exactly once.
        expect(s.excerpt.split(s.proof)).toHaveLength(2)
      }
    },
  )
})
