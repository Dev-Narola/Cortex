#!/usr/bin/env bash
# Container entrypoint: check the settings, migrate the database, start one role.
#
#   start.sh api | worker
set -Eeuo pipefail

ROLE="${1:-api}"
log() { printf '[%s] %-5s %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$1" "$2"; }

# These have a local default or none, so the app would start and then lose data
# or fail later. It checks its other settings itself (validate_runtime_settings).
for name in SECRET_KEY DATABASE_URL REDIS_URL S3_BUCKET; do
    if [[ -z "${!name:-}" ]]; then
        log ERROR "$name is not set"
        exit 1
    fi
done

if [[ "${RUN_DB_MIGRATIONS_ON_START:-true}" == true ]]; then
    log INFO "running database migrations"
    alembic upgrade head
fi

# exec: the app gets the SIGTERM of "docker stop" and shuts down cleanly.
log INFO "starting $ROLE"
case "$ROLE" in
    api)
        # Keep-alive is longer than nginx's 60 s, so nginx never sends a request
        # on a connection that is just being closed. nginx and the app log each request.
        exec uvicorn src.main:app \
            --host 0.0.0.0 \
            --port 8000 \
            --workers "${API_WORKERS:-1}" \
            --timeout-keep-alive 75 \
            --no-access-log \
            --no-server-header
        ;;
    worker)
        exec python -m arq src.worker.WorkerSettings
        ;;
    *)
        log ERROR "unknown role '$ROLE' (expected api or worker)"
        exit 64
        ;;
esac
