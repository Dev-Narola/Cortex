# ADR 0015: PostgreSQL for everything, also for vectors

- Status: accepted
- Date: 2026-07-24, corrected 2026-12-30. Includes the former ADRs 0002 (PostgreSQL) and 0016 (HNSW index)

## Context

Search by meaning needs a list of numbers, a vector, for each chunk, and a fast way to find the nearest ones. There are special databases for this: Pinecone, Qdrant, Weaviate, Milvus. PostgreSQL can do it too, with the extension `pgvector`.

## Decision

One PostgreSQL 16 database holds the users, the documents, the chunks, the vectors, the words for keyword search and the graph.

## Why

- **Deleting is safe.** A document, its chunks and its vectors go away in one transaction. With two databases, one delete can work and the other can fail, and then deleted text can still be found.
- **One access rule.** `WHERE tenant_id = ...` protects the vectors like every other table.
- **One thing to run**, to back up and to understand.

A special vector database is faster with many millions of vectors. Cortex is far from that.

## The index

Comparing a question with every chunk is exact, but slow when there are many. **HNSW** is an index that jumps through a network of near neighbours. It reads only a small part and finds almost always the right ones, but not always.

| Setting | Value | Meaning |
|---|---|---|
| Distance | cosine | Compares the direction of vectors, not their length |
| `m` | 16 | Links for each vector |
| `ef_construction` | 64 | How carefully the index is built |
| `HNSW_EF_SEARCH` | 40 | How far a search looks. Never less than the number of results asked for |

These are the default values of `pgvector`.

**The problem with many workspaces.** The index covers all workspaces together, and the filter on `tenant_id` runs after it. If the 50 nearest chunks all belong to a big workspace, a small one gets nothing. So every query sets `hnsw.iterative_scan = strict_order`: the index then continues until enough rows are left after the filter. A live test proves this case.

## Consequences

- Vectors take memory on the same small server. `halfvec` halves the size of a vector; see [ADR 0032](0032-provider-recovery-halfvec-llm-reranker.md).
- Many deletes make the index slower. It can be built again while the system runs; see [operations.md](../operations.md).
- Speed and accuracy of the index have not been measured on our data.
- Think again when vector queries become the slow part of a search, or when the index no longer fits in memory.
