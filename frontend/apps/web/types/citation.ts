/** A passage of a document that an answer used. */
export interface Citation {
  /** The number in the text: the source cited as [1] has the index 1. */
  index: number
  documentId: string
  chunkId: string
  documentTitle: string
  /** Position of the passage in its document, from 0. */
  chunkIndex: number
  score: number
  excerpt: string | null
}
