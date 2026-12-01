#!/usr/bin/env bash
# Encrypted backup of the production database (ARCHITECTURE.md §12, D71). Run daily by the systemd
# timer deploy/backup/edeep-backup.timer, as the `ubuntu` user (docker group).
#
#   1. pg_dump in the db container (same PostgreSQL version), custom format (-Fc, compressed);
#   2. encrypted with age to BACKUP_AGE_RECIPIENT before touching the disk: the private key never
#      lives on the server, so neither a compromised server nor the storage can read a backup;
#   3. kept LOCAL_RETENTION_DAYS days in BACKUP_DIR, copied with rclone to BACKUP_RCLONE_REMOTE,
#      where copies older than REMOTE_RETENTION_DAYS are pruned once the new one is uploaded.
#
# Settings come from deploy/.env.prod (POSTGRES_*, BACKUP_*). Logs name files and sizes only.
set -euo pipefail
umask 077

REPO_DIR=${REPO_DIR:-/home/ubuntu/e-deep}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/edeep}
LOCAL_RETENTION_DAYS=${LOCAL_RETENTION_DAYS:-7}
REMOTE_RETENTION_DAYS=${REMOTE_RETENTION_DAYS:-30}

cd "$REPO_DIR"
set -a
# shellcheck source=/dev/null
. deploy/.env.prod
set +a
: "${BACKUP_AGE_RECIPIENT:?Set BACKUP_AGE_RECIPIENT in deploy/.env.prod}"

compose() {
  docker compose --env-file deploy/.env.prod -f deploy/docker-compose.prod.yml "$@"
}

name="edeep-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
partial="$BACKUP_DIR/.$name.partial"
trap 'rm -f "$partial"' EXIT

# pipefail: a failing pg_dump fails the run, and the partial file is never published.
compose exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc \
  | age -r "$BACKUP_AGE_RECIPIENT" -o "$partial"
mv "$partial" "$BACKUP_DIR/$name"
echo "backup written: $name ($(du -h "$BACKUP_DIR/$name" | cut -f1))"

find "$BACKUP_DIR" -maxdepth 1 -name 'edeep-*.dump.age' -mtime +"$LOCAL_RETENTION_DAYS" -delete

if [ -z "${BACKUP_RCLONE_REMOTE:-}" ]; then
  # Fails the unit on purpose: a backup that only lives on this server is not a backup.
  echo "BACKUP_RCLONE_REMOTE is not set: no off-site copy" >&2
  exit 1
fi
rclone copy --s3-no-check-bucket "$BACKUP_DIR/$name" "$BACKUP_RCLONE_REMOTE"
echo "backup uploaded: $name"
# Only after a successful upload: the newest copy is always kept, even if backups stopped for a while.
rclone delete --min-age "${REMOTE_RETENTION_DAYS}d" --include 'edeep-*.dump.age' "$BACKUP_RCLONE_REMOTE"
