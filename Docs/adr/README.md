# Decisions

An ADR (architecture decision record) explains one decision: the problem, what was chosen, why, and what it costs. Read them to learn **why** something is as it is. For **how** it works, start with [Architecture.md](../Architecture.md).

The numbers have gaps, because some records were merged into others or removed when they were no longer true.

| ADR | Decision |
|---|---|
| [0001](0001-modular-monolith.md) | One program with clear modules, not many services |
| [0003](0003-jwt-and-api-key-authentication.md) | Tokens for people, keys for programs |
| [0004](0004-rbac-role-model.md) | Four fixed roles |
| [0006](0006-tenant-scoped-data-access.md) | Every query names the workspace |
| [0007](0007-document-storage-database-consistency.md) | Files in S3, truth in PostgreSQL |
| [0008](0008-arq-for-background-workers.md) | arq and Redis for background jobs |
| [0010](0010-document-processing-idempotency.md) | Document jobs can be repeated safely |
| [0012](0012-chunking-strategy.md) | One way to cut documents |
| [0015](0015-pgvector-over-dedicated-vector-database.md) | PostgreSQL for everything, also for vectors |
| [0017](0017-hybrid-search-and-rrf.md) | Two searches, merged by rank |
| [0019](0019-llm-provider-abstraction.md) | The model provider can be changed with a setting |
| [0020](0020-websocket-streaming.md) | Chat over a WebSocket |
| [0021](0021-conversation-context-management.md) | Old messages become a summary |
| [0022](0022-otel-dependency-set.md) | Logs, metrics and traces |
| [0023](0023-usage-events-and-cost-model.md) | Every model call is counted |
| [0031](0031-react-three-fiber-for-knowledge-graph.md) | React Three Fiber for the graph page |
| [0032](0032-provider-recovery-halfvec-llm-reranker.md) | Half-size vectors, ranking by a model |
| [0033](0033-api-key-lookup-and-request-limits.md) | Find API keys fast, limit requests |
| [0034](0034-local-embedding-model.md) | The embedding model runs on our own server |

**A new decision** gets the next free number (0035) and a line in this table. Keep it to one page. When a decision changes, correct its record and add the date; do not leave a wrong one behind.
