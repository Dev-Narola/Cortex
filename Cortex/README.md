# Cortex backend

The API and the background worker. Python 3.12, FastAPI, SQLAlchemy, PostgreSQL with `pgvector`, Redis and S3. How the parts work together is in [Docs/Architecture.md](../Docs/Architecture.md).

## Run it

Everything in Docker:

```bash
cp .env.example .env                                     # then set NVIDIA_API_KEY
docker compose -f docker/docker-compose.yml up --build   # API on http://localhost:8000
```

Or run the code on your computer, and only the services in Docker:

```bash
docker compose -f docker/docker-compose.yml up -d db redis minio-init
python -m venv .venv                       # then activate it
pip install -c constraints.txt -e ".[dev]"
alembic upgrade head
uvicorn src.main:app --reload              # the API
python -m arq src.worker.WorkerSettings    # the worker, in a second terminal
```

Without the worker, uploaded documents stay `pending`. The first document or search downloads the embedding model (34 MB).

## Folders

| Path | What is there |
|---|---|
| `src/main.py`, `src/api.py` | The app and its routes |
| `src/worker.py` | The background worker |
| `src/core` | Settings, database, Redis, login checks, the model client |
| `src/identity`, `src/ingestion`, `src/retrieval`, ... | One folder for each subject, with `domain`, `application`, `infrastructure` and `interface` inside |
| `alembic/versions` | Database migrations |
| `docker` | The image, the local stack and the production stack |
| `scripts` | Deploy, backup, certificate, canary, evaluation |
| `tests` | `unit`, `integration` and `live` |

## Settings

`src/core/config.py` lists every setting with its default. Values come from the environment or from `.env`. The app stops at start-up when a setting is wrong or dangerous, for example a default `SECRET_KEY` in production.

## Check your change

```bash
pytest --no-cov                          # no server needed
ruff check .
mypy src                                 # must show no errors
python scripts/architecture_check.py     # borders between modules
```

More about the tests is in [Docs/testing.md](../Docs/testing.md).

## Add something

- **A route**: add it in the `interface/rest` folder of its module, and name the lowest role with `require_member` or `require_admin`. Pass `tenant_id` to every repository call.
- **A setting**: add it to `src/core/config.py` with a default that works on a developer's computer.
- **A table or column**: change the model, add a migration, and only add things ([Docs/database.md](../Docs/database.md)).
- **A package**: add it to `pyproject.toml` and its exact version to `constraints.txt`.
