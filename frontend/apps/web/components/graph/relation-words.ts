const WORDS: Record<string, string> = {
  located_in: "is in",
  related_to: "is related to",
}

/** A relation type as the verb of a sentence: "depends_on" reads "depends on". */
export function relationWords(type: string): string {
  return WORDS[type] ?? type.replaceAll("_", " ")
}
