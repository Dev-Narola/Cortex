# Operations

How to run Cortex in production: install, deploy, go back, watch, back up and restore.

Production is one small Linux server with Docker. It runs five containers: `cortex-nginx`, `cortex-api`, `cortex-worker`, `cortex-postgres` and `cortex-redis`. Only nginx is open to the internet. The web app is hosted by Vercel and deploys by itself; see [frontend/README.md](../frontend/README.md).

There is no second server. If this one is lost, Cortex is down until you restore a backup on a new one.

## Files on the server

The repository is at `/opt/cortex`. Two settings files exist only on the server. They are not in git **and not in any backup, so keep a copy in a password manager**.

| File | Holds |
|---|---|
| `Cortex/.env` | Settings and secrets of the app: `SECRET_KEY`, `DATABASE_URL`, `REDIS_URL`, `S3_BUCKET`, `LLM_PROVIDER`, model API keys. Every setting and its default is in `Cortex/src/core/config.py`. The compose file sets `EMBEDDING_PROVIDER` and `EMBEDDING_DIMENSIONS` and wins over this file |
| `Cortex/docker/.env` | Values for the compose file: `POSTGRES_PASSWORD`, `NGINX_SITE`, `CORTEX_PUBLIC_HOST`. `deploy.sh` adds `CORTEX_IMAGE_TAG` and `RUN_DB_MIGRATIONS_ON_START` |

The app refuses to start in production when `SECRET_KEY` is the default or shorter than 32 characters, when `DEBUG` is on, when `CORS_ALLOWED_ORIGINS` contains `*`, or when the API key of a chosen model provider is missing. A wrong setting then stops a deploy, and does not become a silent problem.

## First install

1. Install Docker and git. On a server with 1 GB of memory, add swap.
2. Clone the repository to `/opt/cortex` and write the two settings files. Start with `NGINX_SITE=http`.
3. Give the server rights on the S3 bucket for `tenants/*` and `backups/postgres/*`.
4. Build and start:

   ```bash
   cd /opt/cortex
   CORTEX_IMAGE_TAG=$(git rev-parse --short HEAD) \
     docker compose -f Cortex/docker/docker-compose.prod.yml up -d --build
   ```

5. Tell `deploy.sh` which version runs: write the same tag into `/opt/cortex/.last-good-tag`, and add `CORTEX_IMAGE_TAG=<tag>` to `Cortex/docker/.env`.
6. Get a certificate: `bash Cortex/scripts/tls.sh issue <your-server>`. Then set `NGINX_SITE=tls` and `CORTEX_PUBLIC_HOST=<your-server>` in `Cortex/docker/.env`, and run `docker compose -f Cortex/docker/docker-compose.prod.yml up -d`.
7. Make the folder for the backups with `mkdir -p /opt/cortex/backups`. Without it the first cron job cannot write its log and does not start. Then add the two cron jobs:

   ```
   15 2 * * *  bash /opt/cortex/Cortex/scripts/backup.sh >> /opt/cortex/backups/backup.log 2>&1
   40 3 * * 1  bash /opt/cortex/Cortex/scripts/tls.sh renew
   ```

8. Add the repository secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` and `DEPLOY_KNOWN_HOSTS` in GitHub.

## Deploy

A push to `main` runs CI. When CI is green, `.github/workflows/deploy.yml` connects to the server and runs `Cortex/scripts/deploy.sh`. The script:

1. stops if tracked files on the server were changed by hand;
2. ends without a restart if nothing under `Cortex/` changed and production is healthy;
3. makes a backup, and stops if that fails;
4. builds the image on the server, with the commit as its tag;
5. starts it. The API runs the database migrations;
6. waits up to 5 minutes until api, worker and nginx are healthy and `/health/ready` answers;
7. if they are not, prints the logs, starts the last good version again and ends with an error. GitHub then sends an e-mail.

A deploy is a short outage, because the same containers are replaced.

`GET /system/status` shows the running commit as `git_sha`. It is not public; on the server use `curl http://127.0.0.1:8000/system/status`.

## Go back to an older version

Run the Deploy workflow by hand with an older commit, or run this on the server:

```bash
bash /opt/cortex/Cortex/scripts/deploy.sh <older-commit>
```

This brings back code and settings, **not the database**. It is safe because migrations only add things, with one exception: **code from before 2027-01-02 cannot use today's vector column** (`w6_embedding_halfvec_384`). Search and uploads then fail, until you run `alembic downgrade w5_run_text_and_indexes` with the newer image. The script asks the database for its version, and turns migrations off when the code does not know that version. If a migration damaged data, restore the backup that was made just before the deploy.

## Watch it

**The canary.** `.github/workflows/canary.yml` runs four times a day. It checks from outside:

- the site answers, with PostgreSQL and Redis reachable;
- the last backup is less than 26 hours old and its copy is in S3;
- the disk is at most 85 % full;
- the certificate is valid for 14 more days;
- production uploads a small document, indexes it, finds it and answers a question with a source.

A failed run is the alarm: GitHub e-mails the repository owner. GitHub pauses scheduled workflows after 60 days without a commit, so an unused repository also loses its alarm.

**Health.** `/health` says that the process runs. `/health/ready` also asks PostgreSQL and Redis, and answers `503` when one is down. The container check uses `/health` on purpose: restarting the API does not repair a database.

**Logs.** `docker logs --tail 200 cortex-api`, and the same for the other containers. In production each line is JSON with a `request_id`. To follow one request, take the `X-Request-ID` header of the response and search for it. Docker keeps 3 files of 10 MB for each container, and there is no other log storage. PostgreSQL logs statements slower than 500 ms, without their values.

**Metrics.** `/metrics` uses the Prometheus format and is closed to the public: `curl http://127.0.0.1:8000/metrics` on the server. No Prometheus server is installed. The worker has no metrics.

**Tracing.** Off by default. Set `OTEL_EXPORTER_OTLP_ENDPOINT` to the address of an OpenTelemetry collector to send traces. No collector is installed.

## When something is wrong

| What you see | Look at |
|---|---|
| Documents stay `pending` | `docker logs cortex-worker`. Is the worker running? Then press retry on the document |
| Documents stay in progress | They become `failed` 2 hours after the last attempt. Then retry |
| Many model errors, or status 429 in the logs | The free tier allows about 40 requests a minute. Set `RERANKER_PROVIDER=identity` to save one call for each question |
| Status 410 or "end of life" in the logs | NVIDIA switched a free model off. Choose another one from `https://integrate.api.nvidia.com/v1/models` that your account may use, change its name in `Cortex/src/core/config.py`, and deploy. `Cortex/.env` must not set `NVIDIA_MODEL`, or the old name wins |
| Status 400 with "DEGRADED" in the logs | The chat model is down at NVIDIA. Uploads and search still work, without ranking; chat does not. Wait, or choose another model as in the line above |
| Documents are in `embedding` or `failed` after a change of the embedding model | `docker exec cortex-worker python scripts/reembed.py` puts them in the queue again. `--dry-run` only counts them |
| The site is down after a deploy | Read the Deploy run on GitHub. The old version should be running |
| The disk is full | `docker system df`, then `docker image prune -a`. **Never `docker compose down -v`: `-v` deletes the database** |
| The certificate ends soon | `bash Cortex/scripts/tls.sh renew` |
| Search got slow after many deletes | `REINDEX INDEX CONCURRENTLY ix_document_chunks_embedding;` |

To test a deployment by hand: `python scripts/smoke_e2e.py https://<your-server>` in `Cortex/`. It goes through the main features and leaves two empty workspaces behind.

If a secret leaks: make a new one, put it in the settings file on the server, and restart with `docker compose -f Cortex/docker/docker-compose.prod.yml up -d`. A new `SECRET_KEY` signs out every user.

## Backup

`Cortex/scripts/backup.sh` runs every night at 02:15 UTC and before every deploy. It makes a compressed dump, checks that it can be read, keeps 7 days on the server, and copies it to `s3://<bucket>/backups/postgres/`.

- Up to 24 hours of changes can be lost.
- The uploaded files are in S3 and are not copied anywhere else.
- Redis is not backed up. It holds queued jobs, caches, counters and signed-out tokens. After a loss, retry the documents that were waiting.

**Add this S3 rule by hand, once.** Nothing deletes old dumps in S3. In the S3 console open the bucket, then Management, then Lifecycle rules. Add a rule for the prefix `backups/postgres/` that deletes objects 14 days after creation. Check the prefix twice: a rule for `tenants/` or for the whole bucket would delete the users' files.

## Restore

The dump goes into a **new** database, and then the two databases change names. If a step fails, the old data is still there. **These steps have not been practised yet. Try them once on another machine before you need them.**

```bash
cd /opt/cortex
C="docker compose -f Cortex/docker/docker-compose.prod.yml"
ls -lt backups/                  # 1. choose a dump; if there is none here, download one from S3
bash Cortex/scripts/backup.sh    # 2. keep the present state too, if the database still answers
$C stop api worker               # 3. nobody may write or be connected now
docker exec cortex-postgres sh -c 'createdb -U "$POSTGRES_USER" restored'                 # 4.
docker exec -i cortex-postgres sh -c \
  'pg_restore -U "$POSTGRES_USER" -d restored --exit-on-error' < backups/<file>.dump      # 5.
docker exec cortex-postgres sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 \
  -c "ALTER DATABASE $POSTGRES_DB RENAME TO before_restore" \
  -c "ALTER DATABASE restored RENAME TO $POSTGRES_DB"'                                    # 6.
$C start api worker              # 7. the API brings an older dump to the newest schema
curl -fsS http://127.0.0.1:8000/health/ready   # 8. then sign in and ask a question
```

If step 4 or 5 fails, remove the half-filled database and start api and worker again: `docker exec cortex-postgres sh -c 'dropdb -U "$POSTGRES_USER" restored'`. When everything works, remove `before_restore` in the same way. It holds the old data and uses disk space.

If the dump is **newer** than the running code, deploy the code that made it first. On a new server, do the first install, then steps 3 to 8.

Documents that were uploaded after the dump are gone from the list, but their files are still in S3. Search results may be old for up to 5 minutes, because of the cache.

## Size

The memory limits in `Cortex/docker/docker-compose.prod.yml` are for a server with 1 GB of memory and swap: api 350 MB, worker 450 MB, postgres 300 MB, redis 96 MB, nginx 64 MB. The worker runs 2 jobs at a time (`ARQ_MAX_JOBS`).

The first limit you will meet is not the server but the model API. After that, use a bigger server; it is simpler than a second one. A second API server would need a load balancer. The API keeps no state of its own, so the code allows it, but nobody has tried.
