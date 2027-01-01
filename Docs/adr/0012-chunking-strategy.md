# ADR 0012: One way to cut documents

- Status: accepted. Replaces the first version, which had three ways
- Date: 2026-07-22, changed 2026-12-30

## Context

Search returns passages, not whole documents. So each document is cut into chunks. The size is a compromise:

- **Too large**: one vector must describe many subjects and describes none of them well. The model also gets a lot of text that does not matter.
- **Too small**: "It rose by 12 %" is useless without the sentence before it.

The first version had three cutters, for sentences, for headings and for fixed sizes. That was three sets of rules to test and to explain, for one job.

## Decision

One function, `chunk_text` in `Cortex/src/ingestion/application/chunking.py`, for every file type:

1. **Cut at headings first.** A heading is where the author changed the subject. A `#` inside a code block is not a heading. A title with nothing between it and the next heading joins the section below.
2. A section longer than **1,000 tokens** is cut into several chunks at line ends. A single line that is too long is cut inside.
3. Neighbours in a long section share up to **150 tokens**, taken as whole lines.
4. Each chunk stores its headings (`heading_path`) and the document version.

So that rule 1 works for all files, headings in a DOCX become Markdown headings, and tables become lines like `name | price`.

Tokens are counted with `tiktoken` (`cl100k_base`). The embedding model counts a little differently, which does not matter at this size.

## Why these numbers

1,000 and 150 are common values, and they are a guess for our documents. Nobody has compared them with others yet. `run_evals.py` can do that; see [evaluation.md](../evaluation.md).

## Consequences

- A PDF has no real headings, only large letters. So PDF files are cut by size.
- Chunks do not store the page number of a PDF. A citation shows the passage, not a page.
- The overlap stores some text twice.
- New values change only new documents. Old ones must be processed again.
