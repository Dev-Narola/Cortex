#!/usr/bin/env bash
# Checks what deploy.sh does when a deploy works, fails or is not needed.
# Uses a throwaway git repository and a fake "docker"; run by CI.
set -euo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/deploy.sh"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
export CALLS="$T/calls" RUNNING="$T/running" DB="$T/db" PATH="$T/bin:$PATH"
export PROJECT_DIR="$T/server" HEALTH_TIMEOUT_SECONDS=1
export GIT_CONFIG_GLOBAL=/dev/null GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com

mkdir "$T/bin"
cat > "$T/bin/docker" <<'FAKE'
#!/usr/bin/env bash
# Every container is healthy unless the running tag is $BAD_TAG.
echo "${CORTEX_IMAGE_TAG:-} migrate=${RUN_DB_MIGRATIONS_ON_START:-} $*" >> "$CALLS"
case "$*" in
    *" build api") [[ -z "${BUILD_FAILS:-}" ]] ;;
    *" up -d --remove-orphans")
        echo "$CORTEX_IMAGE_TAG" > "$RUNNING"
        # Like Alembic: the newest migration of the checked-out files.
        if [[ "$RUN_DB_MIGRATIONS_ON_START" == true ]]; then
            cat Cortex/alembic/versions/*.py 2>/dev/null | sed -n 's/^revision = "\(.*\)"$/\1/p' | tail -1 > "$DB"
        fi ;;
    *alembic_version*) cat "$DB" 2>/dev/null ;;
    "inspect "*) [[ "$(cat "$RUNNING" 2>/dev/null)" == "${BAD_TAG:-none}" ]] && echo unhealthy || echo healthy ;;
esac
FAKE
printf '#!/bin/sh\n' > "$T/bin/sleep"
chmod +x "$T/bin/"*

git init -q -b main "$T/origin"
commit() {  # commit <file> <text>
    mkdir -p "$T/origin/$(dirname "$1")"
    echo "$2" > "$T/origin/$1"
    git -C "$T/origin" add -A
    git -C "$T/origin" commit -q -m "$1"
    git -C "$T/origin" rev-parse --short HEAD
}
commit Cortex/scripts/backup.sh 'exit "${BACKUP_RC:-0}"' > /dev/null
commit .gitignore .env > /dev/null
FIRST=$(commit Cortex/docker/redis/redis.conf one)
MIGRATION=$(commit Cortex/alembic/versions/w5.py 'revision = "w5"')
DOCS=$(commit README.md two)
BAD=$(commit Cortex/src/app.py broken)

git clone -q "$T/origin" "$T/server"
git -C "$T/server" checkout -q --detach "$FIRST"
echo "$FIRST" > "$T/server/.last-good-tag"
printf 'POSTGRES_PASSWORD=keep-me' > "$T/server/Cortex/docker/.env"  # no newline at the end, on purpose

deploy() {  # deploy <expected exit code> <ref>
    local rc=0
    : > "$CALLS"
    bash "$SCRIPT" "$2" > "$T/out" 2>&1 || rc=$?
    [[ $rc -eq $1 ]] || fail "deploy.sh $2 ended with $rc, expected $1"
}
fail() { echo "FAIL: $*"; echo "--- output"; cat "$T/out"; echo "--- docker calls"; cat "$CALLS"; exit 1; }
called() { grep -qF -- "$1" "$CALLS" || fail "no docker call has: $1"; }
not_called() { ! grep -qF -- "$1" "$CALLS" || fail "unexpected docker call: $1"; }
state() {  # state <checked-out and remembered tag> <migrate>
    [[ "$(git -C "$T/server" rev-parse --short HEAD)" == "$1" ]] || fail "checkout is not $1"
    [[ "$(cat "$T/server/.last-good-tag")" == "$1" ]] || fail ".last-good-tag is not $1"
    [[ "$(cat "$T/server/Cortex/docker/.env")" == "POSTGRES_PASSWORD=keep-me
CORTEX_IMAGE_TAG=$1
RUN_DB_MIGRATIONS_ON_START=$2" ]] || fail "docker/.env is wrong"
}

BACKUP_RC=1 deploy 1 "$MIGRATION";  not_called compose
BUILD_FAILS=1 deploy 1 "$MIGRATION"; not_called " up "

BACKUP_RC=2 deploy 0 "$MIGRATION"
called "$MIGRATION migrate=true compose"
not_called "--force-recreate"
state "$MIGRATION" true

deploy 0 "$DOCS"
not_called compose

BAD_TAG="$BAD" deploy 1 "$BAD"
called "$BAD migrate=true compose"
called "$MIGRATION migrate=false compose -f Cortex/docker/docker-compose.prod.yml -f .git/no-migrations.yml up -d --remove-orphans"
state "$MIGRATION" false

deploy 0 "$FIRST"  # by hand, to a version without the newest migration
called "$FIRST migrate=false compose"
state "$FIRST" false

git -C "$T/origin" checkout -q -b hotfix "$FIRST"
HOTFIX=$(commit Cortex/src/fix.py fixed)
deploy 0 "$HOTFIX"  # made from that older version: the database is still ahead
called "$HOTFIX migrate=false compose"
state "$HOTFIX" false
git -C "$T/origin" checkout -q main

NEW_CONFIG=$(commit Cortex/docker/redis/redis.conf two)
deploy 0 origin/main
called "$NEW_CONFIG migrate=true compose -f Cortex/docker/docker-compose.prod.yml up -d --no-deps --force-recreate redis"
state "$NEW_CONFIG" true

rm "$T/server/.last-good-tag"  # a server that never finished a deploy
deploy 0 origin/main
called "$NEW_CONFIG migrate=true compose"
state "$NEW_CONFIG" true

echo "deploy.sh: all checks passed"
