# ADR 0023: Every model call is counted

- Status: accepted
- Date: 2026-07-25, corrected 2026-12-30 and 2027-01-02

## Context

Model calls cost money or use up a limit. An admin wants to know how much a workspace uses.

## Decision

Each call to a model provider adds one row to `usage_events`: the workspace, the kind (`embedding` or `completion`; older rows can also say `rerank`), the model, the tokens in and out, and the cost in US dollars. The feature that made the call (`stream`, `rewrite`, `summarize`, `rerank`, `agent` or `graph_extraction`) is not in the table; it is only a label of the metric `cortex_llm_calls_total`.

- **The local embedding model is not counted**, because it costs nothing ([ADR 0034](0034-local-embedding-model.md)). There are `embedding` rows only with `EMBEDDING_PROVIDER=openai`.
- **Tokens come from the provider**, not from our own count. If it reports none, 0 is stored and a warning is logged.
- **The cost is worked out once and stored**, with the version of the price list. A new price never changes the past.
- **Prices** are in `Cortex/src/billing/application/pricing.py`. `CORTEX_LLM_COST_<model>_INPUT` and `CORTEX_LLM_COST_<model>_OUTPUT` replace them, in dollars for 1,000 tokens. A model that is not in the list costs 0.
- **Counting must never break a request.** If a row cannot be written, the user still gets the answer. The error is logged and counted in `cortex_usage_recording_failures_total`.

Everybody in a workspace can read the totals at `GET /api/v1/tenants/me/usage`. Admins can read single rows at `GET /api/v1/usage/events`.

## Consequences

- "Requests" in the usage page means model calls, not questions. One question usually makes two or three.
- The cost is an **estimate**. The bill of the provider is the truth.
- With the free NVIDIA models the cost shows 0. The real limit there is about 40 calls a minute.
- A monthly token limit works only for a workspace with a row in `tenant_limits`. It is checked before a call, so the last answer can go over it.
- The table grows with every call, and nothing cleans it up. The kinds `storage` and `request` are allowed in the table, but nothing writes them.
