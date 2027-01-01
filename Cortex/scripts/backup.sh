#!/usr/bin/env bash
# Back up the production database. Runs on the server: from cron every night,
# and from deploy.sh before every deploy.
#
#   1. pg_dump inside the postgres container -> /opt/cortex/backups
#   2. delete local dumps older than $KEEP_DAYS days
#   3. copy the dump to s3://$S3_BUCKET/backups/postgres/ with the api
#      container's boto3 and credentials (the server has no AWS CLI)
#
# Exit codes: 0 ok, 1 no dump, 2 the dump is only on this server.
# canary.yml reads the last line of the cron log: keep its text.
#
# Cortex/.env and Cortex/docker/.env are not in any backup. Keep a copy.
#
# Restore: see Docs/operations.md.
set -Eeuo pipefail

: "${BACKUP_DIR:=/opt/cortex/backups}"
: "${KEEP_DAYS:=7}"
: "${PG_CONTAINER:=cortex-postgres}"
: "${API_CONTAINER:=cortex-api}"

log() { printf '[%s] %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$*"; }

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
name="cortex-$(date -u +%Y%m%dT%H%M%SZ).dump"
path="$BACKUP_DIR/$name"

log "pg_dump -> $path"
# pg_restore --list fails on an empty or cut-off dump.
if ! docker exec "$PG_CONTAINER" sh -c \
        'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-privileges' > "$path" ||
    ! docker exec -i "$PG_CONTAINER" pg_restore --list < "$path" > /dev/null; then
    rm -f "$path"
    log "ERROR pg_dump failed; older dumps are kept"
    exit 1
fi
chmod 600 "$path"
log "dump ok: $(stat -c %s "$path") bytes"

# Only after a good new dump, so the newest good one is never deleted.
find "$BACKUP_DIR" -maxdepth 1 -name 'cortex-*.dump' -mtime +"$KEEP_DAYS" -delete

log "copy -> s3://\$S3_BUCKET/backups/postgres/$name"
if docker exec -i -e BACKUP_NAME="$name" "$API_CONTAINER" python -c '
import os, sys, boto3
s3 = boto3.client(
    "s3",
    region_name=os.environ.get("S3_REGION"),
    endpoint_url=os.environ.get("S3_ENDPOINT") or None,
    aws_access_key_id=os.environ.get("S3_ACCESS_KEY") or None,
    aws_secret_access_key=os.environ.get("S3_SECRET_KEY") or None,
)
s3.upload_fileobj(sys.stdin.buffer, os.environ["S3_BUCKET"],
                  "backups/postgres/" + os.environ["BACKUP_NAME"],
                  ExtraArgs={"ServerSideEncryption": "AES256"})
' < "$path"; then
    log "off-host copy ok"
else
    log "ERROR off-host copy failed; the dump is only at $path"
    exit 2
fi
