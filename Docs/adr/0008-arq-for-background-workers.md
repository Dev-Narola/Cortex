# ADR 0008: arq and Redis for background jobs

- Status: accepted
- Date: 2026-07-22, corrected 2026-12-30. Includes the former ADR 0009 (Redis as the queue)

## Context

Reading a file, cutting it and making vectors can take minutes. A web request must not wait for that. So the API writes a job into a queue, and another process, the worker, does it.

Two choices: which library, and where the queue lives.

## Decision

**arq** as the library. Jobs are normal `async` Python functions, like the rest of the code. Building the graph is mostly waiting for the model API, and `async` code can wait for several things in one process. Reading, cutting and embedding a file need the processor, so they run in threads.

**Redis** as the queue. Cortex needs Redis anyway, for caches, rate limits and live messages.

The worker is `Cortex/src/worker.py` and starts with `python -m arq src.worker.WorkerSettings`. The jobs are in `Cortex/src/ingestion/workers/tasks.py` and `Cortex/src/knowledge_graph/infrastructure/workers.py`.

| Setting | Value |
|---|---|
| Jobs at the same time (`ARQ_MAX_JOBS`) | 2 |
| Longest job (`ARQ_JOB_TIMEOUT_SECONDS`) | 300 seconds; 900 for building a graph |
| Tries (`ARQ_MAX_TRIES`) | 4 |

## Why not the alternatives

- **Celery** is the best-known choice. It is built for normal, not `async`, functions, and it is much larger.
- **FastAPI background tasks** run inside the API process. A restart loses them, and they take processor time from users.
- **A table in PostgreSQL** would lose nothing and would need no Redis. It would be a good choice too. It needs more code of our own.

## Consequences

- Redis can lose the last second before a crash (`appendonly everysec`), and with it a job. So the **status in PostgreSQL**, and not the queue, says what is done. A document that got stuck is found after 2 hours and marked `failed`.
- A job can run twice. Every job must be safe to repeat; see [ADR 0010](0010-document-processing-idempotency.md).
- Jobs share one event loop. A slow, non-`async` step in one job blocks the others, so file reading runs in a thread.
