# ADR 0010: Document jobs can be repeated safely

- Status: accepted
- Date: 2026-07-22, corrected 2026-12-30. Includes the former ADRs 0011 (document states) and 0013 (retries)

## Context

A worker can stop in the middle of a job: a restart, a crash, a network error. The queue then gives the job out again. Two copies of a job can also run at the same time. Processing a document twice must give the same result as processing it once, without double chunks.

## Decision

**A document has one state at a time.**

```
pending -> parsing -> chunking -> embedding -> indexed
   any step can end in: failed
   failed or pending -> pending    (retry)
   indexed -> pending              (reprocess, version + 1)
```

**A worker must claim a document.** The claim is a single `UPDATE ... WHERE status IN (...)`. The database lets only one worker win. The other sees that no row changed, and stops.

**Chunks are replaced as a whole.** Delete the old ones and add the new ones in one transaction. A reader sees the old set or the new set, never a mix.

**Vectors continue where they stopped.** They are stored batch by batch, and a repeated job makes only the missing ones. The calls that were already paid for are not lost.

**Errors are of two kinds.**

| Kind | Example | What happens |
|---|---|---|
| Will not get better | A broken file, a PDF with a password | `failed` at once, with a readable reason |
| May get better | A timeout, status 429, S3 is down | Try again after about 10, 20 and 40 seconds, 4 tries in all |

The waits have a random part of 10 %, so many documents that failed together do not all come back in the same second. Errors that we do not know count as "may get better".

Each try writes a row in `document_processing_attempts`.

**A worker that dies says nothing.** So a task runs at minutes 5 and 35 of each hour and at start-up. It marks documents as `failed` when they are in progress and their last try began more than 2 hours ago.

## Consequences

- After a crash, a document can look busy for up to 2 hours. The limit is long on purpose: a shorter one could stop a large document that is still being processed.
- While a document is processed again, search uses the old chunks until the new ones are stored.
- The rows of `document_processing_attempts` are never cleaned up.
- The queue may lose a job, but never a document. See [ADR 0008](0008-arq-for-background-workers.md).
