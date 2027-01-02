# ADR 0012: One way to cut documents

- Status: accepted. Replaces the first version, which had three ways
- Date: 2026-07-22, changed 2026-12-30 and 2027-01-02

## Context

Search returns passages, not whole documents. So each document is cut into chunks. The size is a compromise:

- **Too large**: one vector must describe many subjects and describes none of them well. The model also gets a lot of text that does not matter.
- **Too small**: "It rose by 12 %" is useless without the sentence before it.

The first version had three cutters, for sentences, for headings and for fixed sizes. That was three sets of rules to test and to explain, for one job.

## Decision

One function, `chunk_text` in `Cortex/src/ingestion/application/chunking.py`, for every file type:

1. **Cut at headings first.** A heading is where the author changed the subject. A `#` inside a code block is not a heading. A title with nothing between it and the next heading joins the section below.
2. A section longer than **400 tokens** is cut into several chunks at line ends. A single line that is too long is cut inside.
3. Neighbours in a long section share up to **60 tokens**, taken as whole lines.
4. Each chunk stores its headings (`heading_path`) and the document version.

So that rule 1 works for all files, headings in a DOCX become Markdown headings, and tables become lines like `name | price`.

Tokens are counted with `tiktoken` (`cl100k_base`). The embedding model counts a little differently and reads at most 512 of its own tokens, so 400 leaves some room.

## Why these numbers

The first values were 1,000 and 150. They changed with the embedding model ([ADR 0034](0034-local-embedding-model.md)): it ignores everything after 512 tokens, so the second half of a long chunk could not be found by meaning.

On our own documents the change made almost no difference: with vector search alone, the right passage was in the first 5 for 66 % of the questions instead of 65 %. Their sections are short, so few are cut by size. It matters for PDF files, which have no headings. That was not measured.

## Consequences

- A PDF has no real headings, only large letters. So PDF files are cut by size.
- Chunks do not store the page number of a PDF. A citation shows the passage, not a page.
- The overlap stores some text twice.
- New values change only new documents. Old ones must be processed again.
