#!/usr/bin/env bash
# Restores a decrypted pg_dump read on stdin into a database of the production db container
# (ARCHITECTURE.md §12). Decryption happens on the operator's machine, which holds the age private
# key: it never reaches the server. From the Mac:
#
#   age -d -i ~/.config/edeep/backup-age.key edeep-<date>.dump.age \
#     | ssh hermesvps '~/e-deep/deploy/backup/edeep-restore.sh <database>'
#
# <database> other than POSTGRES_DB (e.g. edeep_restore_test): created empty, the prod is untouched.
# <database> = POSTGRES_DB: replaces the production data; stop the API first
# (`docker compose … stop api`), then start it again.
set -euo pipefail

target=${1:?Usage: edeep-restore.sh <database> (dump on stdin)}
case "$target" in
  *[!a-z0-9_]*) echo "Database name: lowercase letters, digits and _ only" >&2; exit 2 ;;
esac

REPO_DIR=${REPO_DIR:-/home/ubuntu/e-deep}
cd "$REPO_DIR"
set -a
# shellcheck source=/dev/null
. deploy/.env.prod
set +a

compose() {
  docker compose --env-file deploy/.env.prod -f deploy/docker-compose.prod.yml "$@"
}

if [ "$target" != "$POSTGRES_DB" ]; then
  # </dev/null: `compose exec` forwards stdin, which holds the dump meant for pg_restore.
  compose exec -T db dropdb -U "$POSTGRES_USER" --if-exists "$target" </dev/null
  compose exec -T db createdb -U "$POSTGRES_USER" "$target" </dev/null
fi
compose exec -T db pg_restore -U "$POSTGRES_USER" -d "$target" --clean --if-exists --no-owner --exit-on-error
echo "restored into $target"
