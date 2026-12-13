#!/bin/bash
# =============================================================================
# fe-deploy.sh - ZERO-DOWNTIME rolling frontend deploy (2026-12-10)
# Location: ~/resume-builder-frontend/fe-deploy.sh (committed in the frontend repo)
#   Frontend A = compose service "frontend"   -> 127.0.0.1:3000
#   Frontend B = compose service "frontend-b" -> 127.0.0.1:3001  (~/zdt/docker-compose.zdt.yml)
#   nginx upstream rb_frontend balances both and retries the other one on error/502/503.
# Steps: tag running image as :prev -> build :latest -> recreate A, wait 200 -> recreate B, wait 200.
# If a step fails, the other container keeps serving and the script stops.
#
# Usage:
#   ~/resume-builder-frontend/fe-deploy.sh               build current frontend checkout + rolling restart
#   ~/resume-builder-frontend/fe-deploy.sh --no-build    rolling restart on the existing :latest image
#   ~/resume-builder-frontend/fe-deploy.sh --rollback    retag :prev as :latest, then rolling restart (no build)
#   ~/resume-builder-frontend/fe-deploy.sh --cleanup-only [--dry-run]   only run the image/cache cleanup (or just print it)
# Rollback tags: each build shifts :rollback-1 -> :rollback-2, :prev -> :rollback-1, running -> :prev.
# AUTO CLEANUP (approved by Muhammad 2026-12-10): after BOTH A and B are healthy (build / --no-build
# only, never after a failure or --rollback) old resume-builder-frontend images are removed by ID,
# keeping :latest :prev :rollback-1 :rollback-2 and every image used by any container; then the
# buildx "devops" cache is trimmed to 2 GB. Cleanup errors are only warnings.
# Old single-container script (fe-deploy.sh.bak-zdt-20261210045138): no longer in ~
# =============================================================================
set -euo pipefail

D=/home/ubuntu/resume-builder-backend/deploy
P=resume-builder
IMG=resume-builder-frontend
ZDT=/home/ubuntu/zdt/docker-compose.zdt.yml
HEALTH_WAIT=${HEALTH_WAIT:-90}
C=(docker compose --project-name "$P" --project-directory "$D"
   --env-file /home/ubuntu/resume-builder-backend/.env
   -f "$D/docker-compose.prod.yml" -f "$ZDT")

log() { echo "[$(TZ=Asia/Karachi date '+%F %T PKT')] $*"; }
die() { log "ERROR: $*"; exit 1; }

MODE=build
DRY=0
for a in "$@"; do
  case "$a" in
    --no-build) MODE=nobuild ;;
    --rollback) MODE=rollback ;;
    --cleanup-only) MODE=cleanup ;;
    --dry-run) DRY=1 ;;
    *) die "unknown option $a (use --no-build, --rollback, --cleanup-only [--dry-run])" ;;
  esac
done
[[ $DRY == 1 && $MODE != cleanup ]] && MODE=cleanup   # --dry-run alone = cleanup-only dry run

# Only one deploy at a time.
exec 9>/tmp/fe-deploy.lock
flock -n 9 || die "another fe-deploy.sh is already running"

code() { curl -s -o /dev/null --max-time 5 -w '%{http_code}' "http://127.0.0.1:$1/" || true; }

wait_200() { # port name
  local port=$1 name=$2 t=0 c
  while (( t < HEALTH_WAIT )); do
    c=$(code "$port")
    if [[ $c == 200 ]]; then log "$name (:$port) is healthy (200) after ${t}s"; return 0; fi
    sleep 2; t=$((t+2))
  done
  log "$name (:$port) did not return 200 within ${HEALTH_WAIT}s (last: $c)"
  return 1
}

rollback_hint() {
  log "ROLLBACK (old image): ~/resume-builder-frontend/fe-deploy.sh --rollback"
  log "  (= docker tag $IMG:prev $IMG:latest && ~/resume-builder-frontend/fe-deploy.sh --no-build)"
}

roll() { # service port other_port other_name
  local svc=$1 port=$2 oport=$3 oname=$4
  [[ $(code "$oport") == 200 ]] || die "$oname (:$oport) is not serving 200, refusing to restart $svc"
  log "recreating $svc (:$port) while $oname (:$oport) serves traffic"
  "${C[@]}" up -d --no-deps --no-build --force-recreate "$svc"
  if ! wait_200 "$port" "$svc"; then
    log "ABORT: $svc is unhealthy; $oname (:$oport) is still serving the site."
    log "logs: docker logs --tail 100 ${P}-${svc}-1"
    rollback_hint
    exit 1
  fi
}

id_of() { docker image inspect -f '{{.Id}}' "$1" 2>/dev/null || true; }
warn() { log "WARNING: $*"; }

# Delete old frontend images by exact ID (never prune -a / system prune / volumes), then trim the
# buildx cache. Never fatal: every failure is a warning.
cleanup() {
  local dry=$1 i c t tags n=0
  declare -A KEEP=()
  for t in latest prev rollback-1 rollback-2; do
    i=$(id_of "$IMG:$t"); [[ -n $i ]] && KEEP[$i]="${KEEP[$i]:+${KEEP[$i]} }$IMG:$t"
  done
  for c in $(docker ps -aq 2>/dev/null); do
    i=$(docker inspect -f '{{.Image}}' "$c" 2>/dev/null || true)
    [[ -n $i ]] && KEEP[$i]="${KEEP[$i]:+${KEEP[$i]} }container:$(docker inspect -f '{{.Name}}' "$c" | tr -d /)"
  done
  log "cleanup$([[ $dry == 1 ]] && echo ' (DRY RUN, nothing is deleted)'): keep set"
  for i in "${!KEEP[@]}"; do log "  KEEP ${i:7:12}  ${KEEP[$i]}"; done
  # Candidates: every image of repo $IMG + dangling builds labelled as this project's frontend.
  local cands
  cands=$( { docker images --no-trunc -q "$IMG"
             docker images --no-trunc -q -f dangling=true \
               -f label=com.docker.compose.project=resume-builder -f label=com.docker.compose.service=frontend
           } 2>/dev/null | sort -u )
  for i in $cands; do
    [[ -n ${KEEP[$i]+x} ]] && continue
    tags=$(docker image inspect -f '{{join .RepoTags " "}}' "$i" 2>/dev/null || true)
    n=$((n+1))
    if [[ $dry == 1 ]]; then log "  WOULD DELETE ${i:7:12}  ${tags:-<none>}"; continue; fi
    log "  delete ${i:7:12}  ${tags:-<none>}"
    for t in $tags; do [[ $t == "$IMG:"* ]] && { docker rmi "$t" >/dev/null || warn "could not untag $t"; }; done
    if docker image inspect "$i" >/dev/null 2>&1; then
      [[ -z $(docker image inspect -f '{{join .RepoTags ""}}' "$i") ]] \
        && { docker rmi "$i" >/dev/null || warn "could not delete ${i:7:12}"; } \
        || warn "${i:7:12} still has tags outside $IMG, kept"
    fi
  done
  (( n == 0 )) && log "  nothing to delete"
  if [[ $dry == 1 ]]; then
    log "  WOULD RUN: docker buildx prune --builder devops --reserved-space 2gb -f (= old --keep-storage 2gb)"
    log "  buildx cache now: $(docker buildx du --builder devops 2>/dev/null | awk '/^Total:/{print $2}')"
  else
    docker buildx prune --builder devops --reserved-space 2gb -f >/dev/null || warn "buildx prune failed"
    log "  buildx cache after prune: $(docker buildx du --builder devops 2>/dev/null | awk '/^Total:/{print $2}')"
  fi
  return 0
}

if [[ $MODE == cleanup ]]; then
  cleanup "$DRY" || warn "cleanup failed"
  exit 0
fi

log "mode=$MODE"
log "before: A=$(code 3000) B=$(code 3001)"

if [[ $MODE == rollback ]]; then
  docker image inspect "$IMG:prev" >/dev/null 2>&1 || die "$IMG:prev does not exist"
  log "retag $IMG:prev ($(docker image inspect -f '{{.Id}}' $IMG:prev | cut -c8-19)) -> $IMG:latest"
  docker tag "$IMG:prev" "$IMG:latest"
elif [[ $MODE == build ]]; then
  # Rollback point: the image A is running right now.
  CUR=$(docker inspect -f '{{.Image}}' "${P}-frontend-1" 2>/dev/null || docker image inspect -f '{{.Id}}' "$IMG:latest")
  OLDPREV=$(id_of "$IMG:prev")
  if [[ -n $OLDPREV && $OLDPREV != "$CUR" ]]; then   # rotate: rollback-1 -> rollback-2, prev -> rollback-1
    R1=$(id_of "$IMG:rollback-1")
    [[ -n $R1 && $R1 != "$OLDPREV" ]] && docker tag "$R1" "$IMG:rollback-2"
    docker tag "$OLDPREV" "$IMG:rollback-1"
    log "rotated rollback tags: rollback-1=${OLDPREV:7:12} rollback-2=$(id_of "$IMG:rollback-2" | cut -c8-19)"
  fi
  docker tag "$CUR" "$IMG:prev"
  log "tagged current image ${CUR:7:12} as $IMG:prev"
  export FE_GIT_SHA=$(git -C /home/ubuntu/resume-builder-frontend rev-parse HEAD)
  log "building frontend (FE_GIT_SHA=${FE_GIT_SHA:0:7})"
  "${C[@]}" build frontend
  log "built $IMG:latest = $(docker image inspect -f '{{.Id}}' $IMG:latest | cut -c8-19)"
fi

# B may be missing (e.g. after a full deploy.sh run, which removes it as an orphan): start it first.
if [[ $(code 3001) != 200 ]]; then
  log "frontend-b (:3001) is not serving; starting it first"
  "${C[@]}" up -d --no-deps --no-build frontend-b
  wait_200 3001 frontend-b || { log "ABORT: frontend-b did not start; A untouched."; rollback_hint; exit 1; }
fi

roll frontend 3000 3001 frontend-b
sleep 6   # let nginx's fail_timeout (5s) for A expire before B goes down
roll frontend-b 3001 3000 frontend

log "done: A=$(code 3000) B=$(code 3001), image $(docker image inspect -f '{{.Id}}' $IMG:latest | cut -c8-19)"
docker ps --filter "name=${P}-frontend" --format '  {{.Names}}  {{.Image}}  {{.Status}}'

# Both A and B passed their health checks (any failure exited above). No cleanup after --rollback.
if [[ $MODE != rollback ]]; then
  cleanup 0 || warn "cleanup failed (deploy itself succeeded)"
fi
log "deploy finished OK"
