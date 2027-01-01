# ADR 0006: Every query names the workspace

- Status: accepted
- Date: 2026-07-22

## Context

Many workspaces share one database. The worst bug in such a system is one forgotten `WHERE tenant_id = ...`: a customer sees the documents of another customer.

## Decision

1. Every row that belongs to a workspace has a `tenant_id` that cannot be null, also when it could be found through another table. Chunks have their own `tenant_id`, so search does not need a join.
2. Repository functions take `tenant_id` as a **required, named argument**: `get_by_id(document_id, tenant_id=...)`. Forgetting it is an error at once.
3. The value comes from the token or the API key, never from the request.
4. A row of another workspace gives the same `404` as a row that does not exist. A `403` would say that it exists.
5. Files in S3 have the workspace in their name: `tenants/{tenant_id}/documents/{document_id}/original/{filename}`. Redis keys and channels have it too.

## Why not the alternatives

- **One database for each workspace** is the strongest separation. But each migration must then run many times, and a small server cannot hold hundreds of connection pools.
- **Row-level security in PostgreSQL** makes the database check every query. It would be a good second wall. It was left out because the workspace must then be set on every connection, and a mistake there is easy to make and hard to see.

## Consequences

- The separation depends on our code. A new query without the filter is a leak that the database does not stop.
- So there are tests with two workspaces for documents, search, MCP and API keys.
- Vector search has a special problem: the index covers all workspaces, and the filter runs after it. [ADR 0015](0015-pgvector-over-dedicated-vector-database.md) explains how that is solved.
