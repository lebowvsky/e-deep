#!/usr/bin/env bash
# Deploys one commit of main on the VPS (ARCHITECTURE.md §12, D72 to D74). Installed as
# /usr/local/bin/edeep-deploy, the forced command of the CI deploy key: GitHub Actions can run this
# script and nothing else, its only input being the SHA (SSH_ORIGINAL_COMMAND).
#
#   edeep-deploy [--dry-run] <full sha>
#
# 1. the SHA must be a commit of origin/main;            5. migrations, with the new api image;
# 2. checkout of that commit (compose, backup scripts);  6. up --wait, then /api/health via Caddy;
# 3. pull of its images from GHCR (public);              7. TAG=<sha> in .env.prod, old images pruned.
# 4. encrypted backup (D71) before any migration;
#
# A failure from step 5 on rolls the containers back to the previous TAG and commit; migrations are
# not reverted, hence the expand/contract rule (D73). --dry-run stops after steps 1 and 3 (check).
set -euo pipefail

REPO_DIR=${REPO_DIR:-/home/ubuntu/e-deep}
HEALTH_TIMEOUT=${HEALTH_TIMEOUT:-120}
LOCK_FILE=${LOCK_FILE:-/home/ubuntu/.edeep-deploy.lock}

if [ -n "${SSH_ORIGINAL_COMMAND:-}" ]; then
  read -r -a args <<<"$SSH_ORIGINAL_COMMAND"
else
  args=("$@")
fi
dry_run=false
if [ "${args[0]:-}" = "--dry-run" ]; then
  dry_run=true
  args=("${args[@]:1}")
fi
if [ "${#args[@]}" -ne 1 ] || ! [[ "${args[0]}" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Usage: edeep-deploy [--dry-run] <full commit sha>" >&2
  exit 2
fi
sha=${args[0]}

log() { echo "[deploy $(date -u +%H:%M:%S)] $*"; }

exec 9>"$LOCK_FILE"
flock -w 600 9 || { echo "Another deployment is still running" >&2; exit 1; }

cd "$REPO_DIR"
env_value() { sed -n "s/^$1=//p" deploy/.env.prod | tail -1 | tr -d "'\""; }
owner=$(env_value GHCR_OWNER)
owner=${owner:-lebowvsky}
web_domain=$(env_value WEB_DOMAIN)
previous_tag=$(env_value TAG)
previous_commit=$(git rev-parse HEAD)

compose() {
  TAG="$1" docker compose --env-file deploy/.env.prod -f deploy/docker-compose.prod.yml "${@:2}"
}

git fetch --quiet origin main
if ! git merge-base --is-ancestor "$sha" origin/main 2>/dev/null; then
  echo "Refused: $sha is not a commit of main" >&2
  exit 3
fi
for service in api caddy; do
  if ! docker manifest inspect "ghcr.io/$owner/e-deep-$service:$sha" >/dev/null 2>&1; then
    echo "Refused: no public image ghcr.io/$owner/e-deep-$service:$sha" >&2
    exit 4
  fi
done
log "checks passed for $sha (deployed: ${previous_tag:-none})"
if [ "$dry_run" = true ]; then
  exit 0
fi

git checkout --quiet --detach "$sha"
restore_checkout() { git checkout --quiet --detach "$previous_commit"; }

if ! compose "$sha" pull --quiet api caddy; then
  restore_checkout
  echo "Image pull failed: nothing changed" >&2
  exit 1
fi
log "images pulled"

if ! deploy/backup/edeep-backup.sh; then
  restore_checkout
  echo "Backup failed: deployment stopped before any migration" >&2
  exit 1
fi
log "pre-deployment backup done"

healthy() {
  [ "${EDEEP_DEPLOY_FAIL_HEALTHCHECK:-}" != "1" ] \
    && curl --fail --silent --show-error --max-time 10 --retry 5 --retry-delay 2 --retry-all-errors \
      --resolve "$web_domain:443:127.0.0.1" "https://$web_domain/api/health" | grep -q '"status":"ok"'
}

rollback() {
  echo "Deployment of $sha failed: rolling back to ${previous_tag:-none}" >&2
  restore_checkout
  if [ -n "$previous_tag" ]; then
    compose "$previous_tag" up -d --wait --wait-timeout "$HEALTH_TIMEOUT" || true
  fi
  exit 1
}

compose "$sha" run --rm api npm run --silent migration:run:prod || rollback
log "migrations applied"
compose "$sha" up -d --wait --wait-timeout "$HEALTH_TIMEOUT" || rollback
healthy || rollback
log "healthy"

sed -i "s/^TAG=.*/TAG=$sha/" deploy/.env.prod
# Keeps the deployed images and the previous ones (rollback); removes the rest.
for service in api caddy; do
  # `|| true`: nothing left to remove makes grep exit 1, which pipefail would turn into a failure.
  docker image ls "ghcr.io/$owner/e-deep-$service" --format '{{.Tag}}' \
    | { grep -vxF -e "$sha" -e "${previous_tag:-none}" || true; } \
    | while read -r tag; do docker image rm --force "ghcr.io/$owner/e-deep-$service:$tag" >/dev/null; done
done
docker image prune --force >/dev/null
log "deployed $sha"

if ! cmp -s "$REPO_DIR/deploy/ci/edeep-deploy.sh" "$0"; then
  echo "Note: deploy/ci/edeep-deploy.sh changed; reinstall it (ARCHITECTURE.md §12)" >&2
fi
