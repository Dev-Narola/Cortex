# ADR 0007: Files in S3, truth in PostgreSQL

- Status: accepted
- Date: 2026-07-22, corrected 2026-12-30. Includes the former ADR 0005 (object storage)

## Context

An uploaded file is up to 10 MB. In the database it would make every backup large and slow. So files go to object storage (S3) and the database holds a link.

Now two systems must agree, and no transaction covers both. One of them can fail after the other has finished. We must choose which kind of mistake is acceptable.

## Decision

PostgreSQL is the truth. **A file without a row is acceptable. A row without its file is not.**

**Upload**

1. Add the row with status `pending`. Do not commit yet.
2. Write the file to S3.
3. Commit, then put the job in the queue.

If S3 fails, the row is never committed. If the commit fails, a file is left in S3 that nobody sees. If the queue fails, the document stays `pending`, and the user can press retry.

**Delete**

1. Delete the row and commit. The document and its chunks are gone for the user.
2. Delete the file. If this fails, the file is left over.

Any S3-compatible storage works. The local setup uses MinIO.

## Consequences

- Left-over files cost a little money and nothing else. Nothing cleans them up today.
- For privacy this is a weak point: after a failed delete, the content still exists in S3. The failure is in the logs.
- The original file is kept, so a document can be processed again after an improvement, without a new upload.
- The database backup does not contain the files.
