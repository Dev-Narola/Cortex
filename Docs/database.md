# Database

Cortex keeps all its data in one PostgreSQL 16 database with the `pgvector` extension. This page describes the tables, the indexes that matter, and how the schema changes.

The tables are defined in Python in the `models.py` file of each module, and `Cortex/src/models.py` imports them all. Alembic migrations in `Cortex/alembic/versions` make the real schema.

## Why one database

A document, its chunks and their vectors belong together. In one database they are deleted together, in one transaction, and the same `WHERE tenant_id = ...` protects all of them. A separate vector database would need its own backup, its own access rules, and a way to repair the two when they disagree. The reasons are in [ADR 0015](adr/0015-pgvector-over-dedicated-vector-database.md).

## Rules for every table

- Every row that belongs to a workspace has a `tenant_id` that cannot be null. Every query filters on it ([ADR 0006](adr/0006-tenant-scoped-data-access.md)).
- Ids are random UUIDs, so an id does not tell how many rows exist.
- Times are stored with a time zone, in UTC.
- A `CHECK` rule in the database guards the fixed lists of values in `documents`, `conversation_messages`, `usage_events` and `audit_log`. In the other tables, such as `users.role`, only the application checks them.

## Identity tables

**`tenants`**: a workspace. `slug` is unique and used at login. `plan` (`free`, `pro`, `enterprise`) is stored, but no limit depends on it. `settings` is JSON.

**`users`**: `tenant_id`, `email`, `password_hash` (bcrypt), `role` (`viewer`, `member`, `admin`, `owner`), `is_active`, `last_login`. An e-mail address is unique **inside one workspace**, so one person can have an account in two workspaces.

**`api_keys`**: `key_lookup` is the SHA-256 of the key and has a unique index, so one query finds a key. `key_hash` is a bcrypt hash. `scopes` holds `documents:read`, `documents:write` or both. `created_by` is the user who made the key. `rate_limit_per_min` is optional. `revoked_at` is set when the key is switched off.

**`tenant_limits`**: an optional row that changes the limits of one workspace: `requests_per_minute`, `token_limit` (per month) and `agent_execution_limit` (per hour).

## Document tables

**`documents`**: one row for each file or web page. `source_type` is `upload`, `url` or `api`. `status` is `pending`, `parsing`, `chunking`, `embedding`, `indexed` or `failed`. `storage_uri` points to the file in S3; the database never holds the file. `version` goes up when a document is processed again. `last_error` holds the reason of a failure. `created_by` uses `ON DELETE RESTRICT`: a user with documents cannot be deleted.

**`document_chunks`**: the pieces that search reads.

| Column | Meaning |
|---|---|
| `content` | The text |
| `chunk_index` | Position in the document. Unique inside the document |
| `token_count` | Size in tokens |
| `metadata` | Heading path, parser name, document version, page count of a PDF |
| `embedding` | `halfvec(384)`: 384 numbers in 16-bit form |
| `embedding_model` | The model that made the vector |
| `tsv` | Words for keyword search. A database trigger fills it from `content` |

**`document_processing_attempts`**: one row for each time the worker tried a document, with the start, the end and the error.

## Chat tables

**`conversations`**: `user_id` is the owner, and only the owner can read it. `summary` is the short text that replaces old messages. `summarized_through` is the time of the last message in that summary.

**`conversation_messages`**: `role` is `user`, `assistant` or `system`. `retrieved_chunk_ids` lists the chunks that the answer used, so sources still work after a reload. `cost_usd` exists but nothing fills it; cost is in `usage_events`.

## Agent tables

**`agents`**: name, prompt, model and settings. Deleting an agent sets `deleted_at`, because its runs must stay readable. The name of a deleted agent can be used again: the unique index covers only rows where `deleted_at IS NULL`.

**`agent_runs`**: `input`, `output`, `status`, `steps` (JSON, one item for each model turn or tool call) and `total_tokens`. There is no separate table for tool calls.

## Knowledge graph tables

**`kg_entities`** (nodes) are unique by workspace, name and type. **`kg_relations`** (edges) are unique by source, target and type. See [knowledge_graph.md](knowledge_graph.md).

## Record tables

**`usage_events`**: one row for each call to a model provider, with tokens and cost ([ADR 0023](adr/0023-usage-events-and-cost-model.md)).

**`audit_log`**: who did what. Two triggers reject `UPDATE`, `DELETE` and `TRUNCATE`, so not even the application can change history. A side effect, on purpose: a workspace that has audit rows cannot be deleted, because deleting it would delete them. Set `is_active` to false instead.

## Tables that nothing uses

`tools`, `mcp_clients` and `mcp_sessions` are in the database, but no code reads or writes them. They come from an older design. They were left in place so that no migration deletes data.

## Indexes that matter

| Index | Table | Why |
|---|---|---|
| `ix_document_chunks_embedding` | `document_chunks` | HNSW, cosine, `m = 16`, `ef_construction = 64`. Finds near vectors without reading all of them |
| `document_chunks_tsv_gin_idx` | `document_chunks` | GIN. Finds chunks by word |
| `ix_document_chunks_tenant_document` | `document_chunks` | Chunks of one document |
| `uq_api_keys_key_lookup` | `api_keys` | One lookup for each API request |
| `ix_users_email` | `users` | Login without a workspace name |
| `ix_kg_relations_target_entity_id` | `kg_relations` | Edges that point **at** an entity |

The HNSW index covers all workspaces together, and the `tenant_id` filter runs after it. A small workspace next to a big one could then get too few results. So each vector query sets `hnsw.iterative_scan = strict_order`, which makes the index continue until it has enough rows. A test in `Cortex/tests/live/test_postgres_live.py` checks this case.

`halfvec` needs half the space of a normal `vector`, and `pgvector` can index it up to 4,000 dimensions instead of 2,000.

## Changing the schema

1. Change the model in the module's `models.py`.
2. Add a migration in `Cortex/alembic/versions`. The newest one today is `w6_embedding_halfvec_384`.
3. Run `alembic upgrade head` in `Cortex/`.

In production the API container runs `alembic upgrade head` when it starts. The worker does not, because two migrations at the same time could collide. CI runs every migration on a real PostgreSQL: up, four steps down, and up again.

**Migrations must only add things.** A rollback of the code does not roll back the database, so old code must be able to use the newer schema. Remove a column in a later release, when no version still reads it. A change of the embedding model is the exception.

Changing the embedding model is special: old and new vectors cannot be compared. It needs a migration that clears the vectors, and then `Cortex/scripts/reembed.py`. Older code cannot use the new column, so after a rollback also run `alembic downgrade` to the revision before it. See [ADR 0032](adr/0032-provider-recovery-halfvec-llm-reranker.md).

## Connections

The API uses one synchronous and one asynchronous engine, and each has its own pool. So one API process can hold up to `2 x (DB_POOL_SIZE + DB_MAX_OVERFLOW)` connections. Production sets 5 and 5, which gives 20. PostgreSQL allows 50. Count again before you raise `API_WORKERS`. A query that waits for a lock gives up after 30 seconds.
