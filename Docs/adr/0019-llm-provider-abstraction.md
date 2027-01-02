# ADR 0019: The model provider can be changed with a setting

- Status: accepted
- Date: 2026-07-24, corrected 2026-12-30 and 2027-01-02. Includes the former ADR 0030 (NVIDIA as provider)

## Context

Cortex calls a language model for chat, for agents, for the graph and for ranking. Providers change prices, retire models and have bad days. The code that builds an answer should not know which company is behind it.

## Decision

The code depends on small interfaces, and a setting chooses what is behind them:

| Setting | Values |
|---|---|
| `LLM_PROVIDER` | `openai` or `nvidia` |
| `EMBEDDING_PROVIDER` | `local` (a model on our own server, [ADR 0034](0034-local-embedding-model.md)) or `openai` |
| `RERANKER_PROVIDER` | `llm` or `identity` (no ranking) |

NVIDIA offers its chat models with the same web API as OpenAI. So both use the same Python package, `openai`, with another address (`NVIDIA_BASE_URL`). This needs no second package and almost no extra code.

There are two interfaces for chat models, because the needs are different:

- `Cortex/src/conversation/domain/ports.py`: `complete` and `stream`, for chat and ranking.
- `Cortex/src/core/llm.py`: `generate`, which can call tools, for agents and the graph.

The package `openai` is imported in only three files: `Cortex/src/core/llm.py`, `Cortex/src/conversation/infrastructure/llm/openai.py` and `Cortex/src/embedding/infrastructure/providers/openai.py`.

## Why not a framework

Libraries such as LangChain or LiteLLM support many providers. Cortex needs two kinds of calls. A framework would be more code to follow when something goes wrong, and it changes often.

## Consequences

- Tests use a fake model, so they are fast and cost nothing.
- A provider with the same web API needs only a new address and key. One with another API, such as Anthropic, needs a new class for each interface.
- Changing the chat model is easy. Changing the **embedding** model is not: all stored vectors must be made again.
- In production the app does not start when the key of a chosen provider is missing.
- Models are not equal. A prompt that works with one can work worse with another, so run the evaluation after a change.
