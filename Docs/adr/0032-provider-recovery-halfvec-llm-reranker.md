# ADR 0032: New embedding model, half-size vectors, ranking by a model

- Status: accepted
- Date: 2026-10-18, corrected 2026-12-30, models changed 2027-01-01. Includes the former ADRs 0014 (embedding provider) and 0018 (reranking)

## Context

On 2026-10-18 production could not index, search or chat. NVIDIA had switched off the embedding model `nvidia/nv-embedqa-e5-v5` on 2026-08-25. The OpenAI account had no credit. No ranking model was available for our account any more.

A vector only makes sense together with the model that made it. Without that model, a new question cannot be compared with old vectors. All stored vectors were useless.

One free embedding model was left, `nvidia/nemotron-3-embed-1b`. It gives vectors with 2,048 numbers. The normal `vector` type of `pgvector` can be indexed only up to 2,000.

## Decision

**1. Vectors are stored as `halfvec(2048)`.** This type uses 16 bits for a number instead of 32. It can be indexed up to 4,000 numbers and needs half the space. The numbers are less exact. We accept that; what it changes in the results was not measured.

**2. One function makes the embedding client**, `build_embedding_provider`, for documents and for questions. They can then never use different models. The model is told if a text is a passage or a question, because it was trained that way.

**3. A wrong size stops the app.** `EMBEDDING_DIMENSIONS` must be the same as the column, or the app does not start. Before, long vectors were cut without a word, and search quietly became bad.

**4. The chat model does the ranking.** The two searches see the question and the passage apart. A reranker reads both together, which is more exact but too slow for all chunks. So it gets only the best 10, in one call, cut to 2,000 characters each, and gives each a score from 0 to 10. On an error, or after 15 seconds, the merged order is used.

## Change of 2027-01-01

It happened again. NVIDIA switched off the chat model `openai/gpt-oss-20b` on 2026-11-18 and `nvidia/nemotron-3-embed-1b` on 2026-11-23. The canary found it on its first run.

- **Chat: `qwen/qwen4-35b-a3b`.** It passed four small checks: an answer with its source, a question without an answer in the sources, a ranking, and a tool call. Most calls took one to three seconds. This says little about quality; run the evals for that.
- **Embedding: `nvidia/nemotron-3.5-embed-1b`.** Its documentation says 2,048 numbers, so the column stays. It was down at NVIDIA on that day, so **it is not tested**. The other embedding models on NVIDIA's list were down too or closed to our account. Until it works, search uses only keywords. New documents get the status `failed`, but their text is stored, so keyword search finds them.
- **A question waits at most 5 seconds for its vector** (`QUERY_EMBEDDING_TIMEOUT`). Before, a model that did not answer could hold up a question for two minutes.
- NVIDIA says that the text part of the new embedding model is the old one, unchanged, so the stored vectors should still fit. We could not check it. When the model is back: embed some stored chunks again and compare. If they differ, clear the old vectors. Then run `reembed.py`, which also finishes the uploads that failed meanwhile.

## Consequences

- To change the embedding model again: a migration that clears the vectors (and changes the column if the size is different), new settings, a deploy, and then `Cortex/scripts/reembed.py`. Vector search finds nothing for a document until it is done; keyword search still works.
- OpenAI's `text-embedding-3-large` can give 2,048 numbers too, so it fits the same column. The vectors must still be made again.
- Ranking costs one model call for each search, and waiting time. `RERANKER_PROVIDER=identity` turns it off.
- A chat model was not trained for ranking. In a test with 21 of the evaluation questions, on keyword results only, the right passage was first 8 times without ranking and 20 times with it (`qwen/qwen4-35b-a3b`). It took 5.5 seconds in the median. With `NVIDIA_REASONING_EFFORT=none` it took 3.5 seconds, but 2 of 21 rankings failed and answers were slightly worse, so it stays on `low`. [evaluation.md](../evaluation.md) describes the full comparison.
- A free model can disappear again. The canary notices it within hours ([operations.md](../operations.md)). Last time, nobody noticed for weeks.
