# ADR 0034: The embedding model runs on our own server

- Status: accepted. Replaces the embedding part of [ADR 0032](0032-provider-recovery-halfvec-llm-reranker.md)
- Date: 2027-01-02

## Context

Search by meaning needs an embedding model. NVIDIA switched off two of ours in 2026. The next one, `nvidia/nemotron-3.5-embed-1b`, has been reported as down since 2026-12-19. On 2027-01-02 we called every embedding model on NVIDIA's list: none worked for our account. OpenAI costs money. So every upload failed, and search used only keywords.

When a chat model disappears, we change a name. When an embedding model disappears, all stored vectors are lost. So this is the model that we should own.

## Decision

Cortex runs `Snowflake/snowflake-arctic-embed-s` itself, on the processor of the server. It is a small open model (Apache 2.0) that gives vectors with 384 numbers. The Docker build downloads one fixed version of it from Hugging Face into the image. After that, no network is needed. ONNX Runtime, the library that runs the model, reports usage to Microsoft by default; Cortex turns that off.

The API and the worker each load it on first use. The code is in `Cortex/src/embedding/infrastructure/providers/local.py`. OpenAI is still possible, for a server without enough memory: set `EMBEDDING_PROVIDER` to `openai` in `Cortex/docker/docker-compose.prod.yml`, which wins over `Cortex/.env`.

**Documents are cut smaller.** The model reads at most 512 tokens and ignores the rest. So chunks went from 1,000 to 400 tokens; see [ADR 0012](0012-chunking-strategy.md).

## How it was chosen

Three free models answered the 85 evaluation questions that have an answer, on the production server, with 450 MB of memory and vector search alone:

| Model | Right passage in the first 5 | Peak memory | One question | One chunk |
|---|---|---|---|---|
| `snowflake-arctic-embed-s` | 66 % | 277 MB | 11 ms | 0.2 s |
| `bge-small-en-v1.5` | 68 % | 311 MB | 13 ms | 0.2 s |
| `multilingual-e5-small` | 64 % | 450 MB, the limit | 11 ms | 0.2 s |

The first two differ by two questions, which means nothing in a test of this size. We took the one that needs less memory.

## Consequences

- No key, no cost, no request limit, and nobody can switch it off. Passages no longer leave the server to be embedded. They still go to the chat model.
- **It is a small model.** Large ones understand more. We could not compare it with NVIDIA's, because that one was down.
- It was trained mainly on English. Search by meaning is weaker in other languages.
- The server does the work. A document with 300 chunks takes about a minute, and two documents at once take twice as long. One try may take 15 minutes and the next one continues where it stopped, so the largest text file (10 MB) needs two.
- Documents from before this change have chunks that are too long for this model. Process them again, not only their vectors.
- The knowledge graph reads the first 30 chunks. They are smaller now, so it covers less of a long document.
- OpenAI's `text-embedding-3-large` can be asked for 384 numbers, so it fits the same column. The vectors must still be made again.
