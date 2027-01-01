#!/usr/bin/env bash
# Deploy a git ref to the production server. Runs on the server itself.
#
#   deploy.sh <git-ref>        e.g. deploy.sh origin/main  |  deploy.sh 1a2b3c4
#
#   1. stop here if nothing under Cortex/ changed and production is healthy
#   2. back up the database
#   3. check out the ref and build the image, tagged with the commit
#   4. start it (the api migrates the database when it starts)
#   5. wait until api, worker and nginx are healthy and /health/ready answers
#   6. healthy: remember the tag. Not healthy: start the last good version again
#      and exit 1
#
# A rollback, automatic or by hand (deploy.sh <older-commit>), brings back code
# and config, not the database. Migrations only add things, so old code can use
# the newer database. For a migration that broke data, restore the dump that
# step 2 made.
set -Eeuo pipefail

REF="${1:?usage: deploy.sh <git-ref>}"
: "${PROJECT_DIR:=/opt/cortex}"
: "${HEALTH_TIMEOUT_SECONDS:=300}"
SERVICES=(api worker nginx)

cd "$PROJECT_DIR"
COMPOSE=(docker compose -f Cortex/docker/docker-compose.prod.yml)
log() { printf '[%s] %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$*"; }

all_healthy() {
    local s
    for s in "${SERVICES[@]}"; do
        [[ "$(docker inspect -f '{{.State.Health.Status}}' "cortex-$s" 2>/dev/null)" == healthy ]] || return 1
    done
    # The checks above do not look at Postgres and Redis; this one does.
    docker exec cortex-api curl -fsS --max-time 15 http://localhost:8000/health/ready > /dev/null
}

wait_healthy() {
    local deadline=$(( SECONDS + HEALTH_TIMEOUT_SECONDS ))
    until all_healthy; do
        (( SECONDS < deadline )) || return 1
        sleep 5
    done
}

# release <tag> <migrate: true|false>: start the checked-out files with that
# image. Returns 1 when it does not become healthy.
release() {
    export CORTEX_IMAGE_TAG="$1" RUN_DB_MIGRATIONS_ON_START="$2"
    local up=("${COMPOSE[@]}")
    if [[ "$2" == false ]]; then
        # The compose file of an older version may fix this to "true"; this file wins over it.
        printf 'services: {api: {environment: {RUN_DB_MIGRATIONS_ON_START: "false"}}}\n' > .git/no-migrations.yml
        up+=(-f .git/no-migrations.yml)
    fi
    if (( ${#STALE[@]} )); then
        "${up[@]}" up -d --no-deps --force-recreate "${STALE[@]}" || return 1
    fi
    # Compose waits for a healthy api, for ever if the api keeps restarting.
    timeout -k 10 "$HEALTH_TIMEOUT_SECONDS" "${up[@]}" up -d --remove-orphans || return 1
    # Reads the checked-out config and, with an older config, the api's new address.
    docker restart cortex-nginx > /dev/null || return 1
    wait_healthy
}

# Compose reads this file, so "docker compose up" by hand starts the same version.
remember() {
    local env=Cortex/docker/.env
    touch "$env" && cp -p "$env" "$env.new" && {  # cp -p: the file stays private
        grep -vE '^(CORTEX_IMAGE_TAG|RUN_DB_MIGRATIONS_ON_START)=' "$env" || true
        printf 'CORTEX_IMAGE_TAG=%s\nRUN_DB_MIGRATIONS_ON_START=%s\n' "$1" "$2"
    } > "$env.new" && mv "$env.new" "$env" || log "WARNING could not write the tag to $env"
}

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    log "ERROR local changes in $PROJECT_DIR; commit or remove them first:"
    git status --short --untracked-files=no
    exit 1
fi

PREV_TAG="$(cat .last-good-tag 2>/dev/null || echo latest)"
git fetch --quiet origin
TAG="$(git rev-parse --short --verify "$REF^{commit}")"

if git diff --quiet "$PREV_TAG" "$TAG" -- Cortex 2>/dev/null && all_healthy; then
    log "nothing under Cortex/ changed since $PREV_TAG and it is healthy; nothing to do"
    exit 0
fi

log "backup before deploy"
rc=0
bash Cortex/scripts/backup.sh || rc=$?
case "$rc" in
    0) ;;
    2) log "WARNING the dump is only on this server: the copy to S3 failed" ;;
    *) log "ERROR backup failed; nothing was changed"; exit 1 ;;
esac

# Docker mounts a config file by inode and git replaces the file, so these two
# keep their old config until their container is made again.
STALE=()
for s in postgres redis; do
    git diff --quiet "$PREV_TAG" "$TAG" -- "Cortex/docker/$s" 2>/dev/null || STALE+=("$s")
done

# After a rollback the database can be newer than the code, and Alembic refuses
# to start on a revision that the code does not have.
MIGRATE=true
REVISION="$(docker exec cortex-postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "select version_num from alembic_version"' 2>/dev/null || true)"
if [[ -n "$REVISION" ]] && ! git grep -qE "^revision.*[\"']${REVISION}[\"']" "$TAG" -- Cortex/alembic/versions; then
    MIGRATE=false
fi

log "deploying $TAG (last good: $PREV_TAG)"
git checkout --quiet --detach "$TAG"
if ! CORTEX_IMAGE_TAG="$TAG" "${COMPOSE[@]}" build api; then
    git checkout --quiet --detach "$PREV_TAG" || true
    log "ERROR the build failed; $PREV_TAG is still running"
    exit 1
fi

if release "$TAG" "$MIGRATE"; then
    echo "$TAG" > .last-good-tag
    remember "$TAG" "$MIGRATE"
    # Keeps images that a container uses. An older tag can be built again from git.
    { docker image prune -af --filter until=336h && docker builder prune -af --filter until=336h; } > /dev/null \
        || log "WARNING could not remove old images"
    log "deploy ok: $TAG healthy"
    exit 0
fi

log "ERROR $TAG is not healthy"
for s in "${SERVICES[@]}"; do
    log "  $s: $(docker inspect -f '{{.State.Status}} {{.State.Health.Status}} restarts={{.RestartCount}}' "cortex-$s" 2>&1)" || true
done
for s in api worker; do
    docker logs --tail 25 "cortex-$s" 2>&1 | sed "s/^/    $s: /" || true
done
# Only its start-up errors: this output is public and the access log has addresses.
docker logs --tail 50 cortex-nginx 2>&1 | grep -F '[emerg]' | tail -3 | sed 's/^/    nginx: /' || true

log "rolling back to $PREV_TAG"
git checkout --quiet --detach "$PREV_TAG" || log "WARNING $PREV_TAG is not a commit; keeping the new config files"
if release "$PREV_TAG" false; then
    remember "$PREV_TAG" false
    log "$PREV_TAG is running again; the deploy of $TAG FAILED"
else
    log "ERROR $PREV_TAG is not healthy either - somebody must look at the server"
fi
exit 1
