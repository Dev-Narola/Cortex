const TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "text/markdown": "Markdown",
  // The API stores an imported web page as plain text too.
  "text/plain": "Text",
}

/** "PDF" for "application/pdf". An unknown type keeps its raw name. */
export function fileType(mime: string): string {
  return TYPES[mime] ?? mime
}
