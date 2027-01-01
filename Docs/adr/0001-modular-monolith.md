# ADR 0001: One program with clear modules

- Status: accepted
- Date: 2026-07-22

## Context

Cortex has several subjects: people, documents, search, chat, agents. There are two usual ways to build that.

**Many small services.** Each subject is its own program. They can be deployed and scaled alone. But every call between them goes over the network and can fail, one change can touch three deployments, and data that belongs together is split over several databases.

**One program.** Simple to run and to change. The danger is that after a year every file uses every other file.

One person builds and runs Cortex, on one small server.

## Decision

One program, split inside into modules (`identity`, `ingestion`, `retrieval`, `conversation` and more, in `Cortex/src`). It runs as two processes from the same image: the API and the worker.

Clear borders do not hold by good will, so a script checks them in CI, `Cortex/scripts/architecture_check.py`:

1. The `domain` layer imports no other layer.
2. Only `interface` code imports `interface` code.
3. No two modules import each other in a circle.

A service may use its repository class directly. An abstract interface exists only where there are really several implementations: model providers, rerankers and file storage.

## Consequences

- A change over several modules is one commit and one deploy.
- One database transaction can cover several modules.
- Everything restarts together. A bug that uses all memory in one module stops the others too.
- The API and the worker can already run on different machines. To split more, `ingestion` would be the first, because it needs the most processor time.
