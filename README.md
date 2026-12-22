# Cortex

Upload documents, then search them and chat with answers that show their sources.

**[Try it live](https://cortex-red-three.vercel.app)**

## What it does

- **Hybrid search:** PostgreSQL full-text search and pgvector embeddings, fused, then reranked by an LLM.
- **Chat with sources:** streamed answers with citations back to the documents.
- **Agents:** tool-calling agents with step, tool and time limits.
- **Knowledge graph:** entities and relations taken from the documents.
- **Many ways in:** REST, GraphQL, WebSockets and an MCP server share one domain layer.
- **Separate tenants:** JWT login, roles, scoped API keys, and token and cost tracking for each tenant.

949 automated tests with 77% coverage run on every change.

## Stack

| Part | Built with |
|---|---|
| Backend | Python, FastAPI, SQLAlchemy, PostgreSQL with pgvector, Redis |
| Frontend | Next.js, React, TypeScript |
| Hosting | Docker on AWS EC2, Vercel for the frontend, GitHub Actions |

## Where things are

| Path | What's there |
|---|---|
| `Cortex/` | The FastAPI backend, its tests, migrations and Docker files |
| `frontend/apps/web/` | The Next.js app |
| `frontend/packages/` | Shared UI, config and the typed API client |
| `Docs/` | Architecture, decisions, runbooks and security notes |
| `FEATURE_STATUS.md` | What is built, tested and checked in production |

## Run it

```bash
make install   # once
make dev       # backend and frontend together
```

Copy `frontend/apps/web/.env.example` to `.env.local` first. It points at a backend on `localhost:8000`. Backend settings are in [Cortex/README.md](Cortex/README.md), and frontend details are in [frontend/README.md](frontend/README.md).

| Command | What it does |
|---|---|
| `make backend-test` | Backend tests |
| `make frontend-test` | Frontend tests |
| `make lint` | Lint both |
| `make typecheck` | Type-check both |
| `make frontend-codegen` | Rebuild the API client after a backend change |

## License

Proprietary.
