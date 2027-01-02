# Testing

What is tested, where, and how to run it. How good the **answers** are is a different question; see [evaluation.md](evaluation.md).

## The idea

A test should fail when a user would notice a problem. So most backend tests send a request to the real app and look at the answer and at the database. The model provider and S3 are replaced by fakes, because a test must give the same result every time. PostgreSQL is not faked where its own behaviour matters: vectors, full-text search and triggers.

## Backend

| Folder | What | Needs |
|---|---|---|
| `Cortex/tests/unit` | Rules and small parts: chunks, roles, limits, agent loop, graph extraction | Nothing |
| `Cortex/tests/integration` | Requests through the real app: login, documents, worker, chat, MCP, separate workspaces | Nothing. It uses SQLite |
| `Cortex/tests/live` | The newest schema, the audit log trigger, keyword and vector search | PostgreSQL with `pgvector`, and Redis |

```bash
cd Cortex
pytest --no-cov                            # everything except live; also: make backend-test
pytest --no-cov tests/unit/agents          # one folder
pytest --no-cov -m live_infra tests/live   # needs DATABASE_URL and a migrated database
```

**Trade-off.** SQLite makes the tests fast and needs no server, but it has no `halfvec`, no HNSW index and no trigger. That is why the live tests exist. When you change SQL that only PostgreSQL knows, add a live test.

## Web app

```bash
cd frontend
pnpm test:unit      # Vitest, in a simulated browser
pnpm lint           # Biome
pnpm typecheck
pnpm test:e2e       # Playwright, in real browsers. Needs a running API
```

Playwright does **not** run in CI, because it needs a whole running system.

## What CI checks

`.github/workflows/ci.yml` runs on every push and has two jobs. Both must be green before a deploy.

**Backend**

1. `ruff` for syntax errors, unknown names, unsorted imports, old syntax and common mistakes.
2. `Cortex/scripts/architecture_check.py` for the borders between modules.
3. `mypy src` with no errors allowed.
4. All tests that need no server. At least 75 % of the lines must be run by a test; the number is in `Cortex/pyproject.toml`.
5. All migrations on a real PostgreSQL: up, four steps down, up again.
6. The live tests.
7. The search evaluation by keyword, by vector and both, with the real embedding model. It needs no model key.

**Production stack**

1. Tests of `deploy.sh`, with a fake Docker: a good deploy, a failed one that goes back, and one with nothing to do.
2. The production compose file is started for real, with TLS, and every service must become healthy.
3. `/metrics` must be closed, and a false client address must not reset the login limit.

`.github/workflows/frontend.yml` runs lint, types, unit tests and a build when `frontend/` changes.

## In production

Tests cannot see a retired model or a full disk. The canary asks production a real question four times a day; see [operations.md](operations.md).

## Not tested

- Load. Nobody has measured how many users one server can carry.
- Restoring a backup.
- Agents with a live model.
- The browser tests are run by hand, so they can get old.

## Rules

- A bug fix starts with a test that shows the bug.
- Delete the tests of deleted code. Do not make a test weaker so that it passes.
- Coverage shows code that no test runs. It does not show that a test is good, so the limit is a floor and not a goal.
