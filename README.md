# Cortex

Upload documents, ask questions, and get answers that show the exact passages they come from.

**[Open the live app](https://cortex-red-three.vercel.app)**

## What it does

- **Chat with sources.** Answers appear word by word. Each source opens the passage behind it. If the documents do not hold the answer, Cortex is told to say so.
- **Search in two ways at once.** By meaning and by word, merged, and then ranked again by a language model.
- **Knowledge graph.** People, products and technologies from your documents, and how they are connected, in 3D.
- **Agents.** A saved prompt that searches in several steps, with limits on time and tool calls.
- **MCP server.** Eight tools for AI clients that speak the Model Context Protocol.
- **Separate workspaces.** Four roles, API keys with scopes, rate limits, usage and an audit log.

## How it works

```mermaid
flowchart LR
    Upload[Upload] --> Worker["Worker: read, cut, make vectors"]
    Worker --> DB[("PostgreSQL + pgvector")]
    Question[Question] --> Search["Search by meaning and by word"]
    DB --> Search
    Search --> Rank["Merge, then rank again"]
    Rank --> Answer["Answer with sources"]
```

A document is read in the background and cut into chunks along its headings. A question finds the best 5 chunks, and the model may use only those. Everything lives in one PostgreSQL database, so a deleted document is gone from search at once. The full story, with the reasons, is in [Docs/Architecture.md](Docs/Architecture.md).

| Part | Built with |
|---|---|
| Backend | Python 3.12, FastAPI, SQLAlchemy, arq |
| Data | PostgreSQL 16 with pgvector, Redis, S3 |
| Models | Chat: NVIDIA (free tier) or OpenAI, chosen with a setting. Embeddings: a small open model that runs on the server |
| Web app | Next.js 15, React 19, TypeScript, Tailwind CSS |
| Hosting | One small AWS server with Docker, Vercel for the web app, GitHub Actions |

## Honest status

The main path works: sign up, upload, search, chat with sources, graph, MCP, API keys. Know these limits before you use it:

- **One small server.** No load balancer and no second copy. A deploy is a short outage.
- **A free model tier** with about 40 calls a minute for all users together. One question needs two or three.
- **No OCR.** Scanned pages have no text and are refused. Citations show the passage, but not a page number.
- **Search and answer quality have no published score yet.** The method is ready ([Docs/evaluation.md](Docs/evaluation.md)), but the full run on the present questions has not been done.
- **Agents** pass their tests with a fake model. They have not been run with a live model since the last big fix.
- **No load test and no practised restore.**

## Run it on your computer

You need Docker, Node.js 20 or newer, pnpm 10, and a free API key from [build.nvidia.com](https://build.nvidia.com).

```bash
# 1. The backend: API, worker, PostgreSQL, Redis and file storage
cd Cortex
cp .env.example .env              # then set NVIDIA_API_KEY in it
docker compose -f docker/docker-compose.yml up --build

# 2. The web app, in a second terminal
cd frontend
pnpm install
cp apps/web/.env.example apps/web/.env.local
pnpm dev
```

Open http://localhost:3000 and make an account. The API describes itself at http://localhost:8000/docs.

| Command | What it does |
|---|---|
| `make backend-test` | Backend tests. No server needed |
| `make frontend-test` | Web app unit tests |
| `make lint` and `make typecheck` | Checks for both parts |

## Documents

| Read this | To learn |
|---|---|
| [Architecture](Docs/Architecture.md) | The parts, and what happens to an upload and a question |
| [Product](Docs/product.md) | Who it is for, what it does and what it leaves out |
| [Database](Docs/database.md) | Tables, indexes, migrations |
| [Knowledge graph](Docs/knowledge_graph.md) | How entities are found and used |
| [MCP](Docs/mcp.md) | How to connect an AI client |
| [Security](Docs/security.md) | Roles, limits, and what is protected how |
| [Operations](Docs/operations.md) | Install, deploy, go back, back up, restore |
| [Testing](Docs/testing.md) and [Evaluation](Docs/evaluation.md) | Does the code work? Are the answers good? |
| [Decisions](Docs/adr/README.md) | Why things are as they are |
| [Backend](Cortex/README.md), [Web app](frontend/README.md), [Design system](Docs/frontend/design-system.md) | How to work on the code |

## License

Proprietary.
