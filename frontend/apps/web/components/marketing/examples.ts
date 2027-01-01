/** Example answers for the website, written by hand. Keep every sentence true for the real product. */

export interface ExampleStatement {
  text: string
  document: string
  passage: number
  excerpt: string
  /** The part of `excerpt` that proves `text`. */
  proof: string
}

export interface Example {
  question: string
  /** Statement 1 stands on source 1, and so on. */
  statements: ReadonlyArray<ExampleStatement>
}

export const EXAMPLES: readonly [Example, ...Example[]] = [
  {
    question: "How does Cortex find the right passage?",
    statements: [
      {
        text: "It searches by words and by meaning at the same time, because each one misses what the other finds.",
        document: "Retrieval Notes.md",
        passage: 14,
        excerpt:
          "Pure vector retrieval misses exact terminology; pure keyword retrieval misses paraphrases. Using both covers the gaps of each.",
        proof: "Using both covers the gaps of each.",
      },
      {
        text: "The two lists are merged by rank.",
        document: "Retrieval Notes.md",
        passage: 12,
        excerpt:
          "Keyword (Postgres full-text) and vector results are merged with reciprocal rank fusion (RRF). RRF is robust to score-scale differences between retrievers.",
        proof:
          "Keyword (Postgres full-text) and vector results are merged with reciprocal rank fusion (RRF).",
      },
      {
        text: "Then a language model reads the best ten and keeps five for the answer.",
        document: "Cortex Architecture.md",
        passage: 9,
        excerpt:
          "The merged list is read once more before an answer is written. A language model scores the best ten passages, and the top five go into the prompt.",
        proof:
          "A language model scores the best ten passages, and the top five go into the prompt.",
      },
    ],
  },
  {
    question: "How can I check an answer?",
    statements: [
      {
        text: "Each number in an answer stands for a passage in one of your documents.",
        document: "Cortex Architecture.md",
        passage: 18,
        excerpt:
          "Sources are sent after the text. The answer carries citation data for each marker: the document, the passage and an excerpt.",
        proof:
          "The answer carries citation data for each marker: the document, the passage and an excerpt.",
      },
      {
        text: "Open it, read the passage, and decide for yourself.",
        document: "Retrieval Notes.md",
        passage: 21,
        excerpt:
          "The reader follows the marker, reads the source, and decides if the answer is right. No score does this for them.",
        proof:
          "The reader follows the marker, reads the source, and decides if the answer is right.",
      },
      {
        text: "When the sources do not hold the answer, the model is told to say so.",
        document: "Answer Rules.md",
        passage: 2,
        excerpt:
          "Ground every claim in the sources. If the answer is not in the sources, say so explicitly. Do not invent facts or source numbers.",
        proof: "If the answer is not in the sources, say so explicitly.",
      },
    ],
  },
  {
    question: "What is in the knowledge graph?",
    statements: [
      {
        text: "People, projects, technologies and other things that your documents name, and how they are connected.",
        document: "Cortex Architecture.md",
        passage: 4,
        excerpt:
          "A language model extracts entities and relationships in the background, after a document is indexed. The result is a graph that people can browse and agents can read.",
        proof:
          "A language model extracts entities and relationships in the background, after a document is indexed.",
      },
      {
        text: "It holds only what comes from your own workspace.",
        document: "Tenant Isolation.md",
        passage: 2,
        excerpt:
          "The knowledge graph is scoped to the tenant. Every graph query filters by tenant, so it does not return entities of another workspace.",
        proof:
          "Every graph query filters by tenant, so it does not return entities of another workspace.",
      },
    ],
  },
]
