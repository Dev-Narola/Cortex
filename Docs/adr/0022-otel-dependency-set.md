# ADR 0022: How we see what the system does

- Status: accepted
- Date: 2026-07-25, corrected 2026-12-30. Includes the former ADR 0027 (metric labels)

## Context

When a question takes 20 seconds, we want to know which part was slow: the database, the search or the model. There are three tools for that:

- **Logs**: what happened, line by line.
- **Metrics**: how often and how long, as numbers over time.
- **Traces**: one request, split into its steps.

## Decision

| Tool | Package | State |
|---|---|---|
| Logs | `structlog` | Always on. JSON in production, with the request id in every line |
| Metrics | `prometheus-client` | Always on, at `/metrics`, API only |
| Traces | `opentelemetry-api`, `opentelemetry-sdk`, `opentelemetry-exporter-otlp-proto-http` | Off, until `OTEL_EXPORTER_OTLP_ENDPOINT` is set |
| Steps inside a trace | `opentelemetry-instrumentation-sqlalchemy`, `-redis` and `-httpx` | With traces |

OpenTelemetry is an open standard, so the traces can go to any tool that speaks it. The spans of an agent run use its names for AI systems (`gen_ai.*`).

The first version also had the packages for FastAPI and arq. They were removed: a small middleware of our own, `TracingMiddleware`, makes one span for each request, and nobody used the rest.

## The rule for metric labels

A metric with labels makes one row in memory for **each combination** of labels. With the workspace id as a label, 1,000 workspaces make 1,000 times more rows, and the monitoring dies before the app does.

So a label may only have a small, known set of values: method, path **pattern** (`/documents/{document_id}`), status, model, result. **Never** an id of a workspace, user or document. A path that matches no route is counted as `unmatched`. For numbers of one workspace, use the table `usage_events`.

## Consequences

- No text of documents, questions or answers goes into logs or traces.
- Traces cost nothing while they are off.
- The worker has no metrics. Its state is in its logs and in `document_processing_attempts`.
- Nothing collects metrics or traces in production today. The canary is the only alarm; see [operations.md](../operations.md).
