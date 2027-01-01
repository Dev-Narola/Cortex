# ADR 0017: Two searches, merged by rank

- Status: accepted
- Date: 2026-07-24, corrected 2026-12-30

## Context

Search by meaning finds "holiday rules" when the question says "days off". But it is weak with exact things: an error code, a product number, a rare name. Search by word is the opposite. Users ask both kinds of questions.

Running both gives two lists. How do we make one?

## Decision

`HybridSearchService` runs both searches, takes the best 50 of each, and merges them with **Reciprocal Rank Fusion** (RRF). Only the **place** in each list counts:

```
score = 1 / (60 + place in vector list) + 1 / (60 + place in keyword list)
```

A chunk that is only in one list gets one part. The best 30 go on; the first 10 of them are read by the reranker ([ADR 0032](0032-provider-recovery-halfvec-llm-reranker.md)).

Example: a chunk at places 3 and 5 gets 1/63 + 1/65 = 0.0313. A chunk at place 1 in only one list gets 1/61 = 0.0164. Being in both lists wins.

## Why not add the scores

A cosine similarity is at most 1. PostgreSQL's `ts_rank` is a different number with a different range, and it changes with the words in the question. The sum would mean nothing. Places can always be compared.

The number 60 comes from the original paper on RRF. It makes the difference between places 1 and 2 small, so one search alone cannot decide everything.

## Details of the keyword search

- PostgreSQL full-text search with English word forms: "running" finds "run".
- The words of a question are connected with **OR**. With AND, a full question such as "how long is a refresh token valid" finds nothing, because no chunk has all the words.
- The order comes from `ts_rank`. It does not know that a rare word is worth more than a common one, as the BM25 method does. PostgreSQL has no BM25 built in.

## Consequences

- When the model that makes vectors is down, search continues with words only.
- The two searches run one after the other, because they share one database session. The calls to the model are the slow part of a search, so running both at once would save little.
- Every result keeps all its scores. An admin can see them with `POST /api/v1/search/debug`.
- Whether merging is really better than one search alone is a question for [evaluation.md](../evaluation.md).
