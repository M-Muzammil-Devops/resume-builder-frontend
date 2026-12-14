#!/bin/bash
# =============================================================================
# fe-deploy.sh - ZERO-DOWNTIME rolling frontend deploy (2026-12-10)
# Location: <frontend checkout>/fe-deploy.sh (committed in the frontend repo; stack layout: <base>/frontend/fe-deploy.sh)
#   Frontend A = compose service "frontend"   -> 127.0.0.1:3000, container fe-a
#   Frontend B = compose service "frontend-b" -> 127.0.0.1:3001, container fe-b
# Layout (detected, nothing to configure):
#   stack   the backend repo's layout (deploy/stack/setup-server.sh): <base>/stack/layout.env exists (<base> = the folder above
#           this repo, or RB_LAYOUT=/path/layout.env). Project, paths, container names (fe-a/fe-b + CTR_PREFIX) and ports
#           (FE_A_PORT/FE_B_PORT) come from layout.env; compose = <BACKEND_DIR>/deploy/stack/docker-compose.yml; every "up"
#           goes through the backend's stack-lib.sh rb_up (never touches db/redis; checks their id+StartedAt before/after).
#   live    the legacy production layout: when ~/zdt/docker-compose.zdt.yml and <backend>/deploy/docker-compose.prod.yml exist
#           (override with FE_LAYOUT=stack|live). Kept only as the rollback path until adoption.
#   nginx upstream rb_frontend balances both and retries the other one on error/502/503.
# Steps: tag running image as :prev -> build :latest -> recreate A, wait 200 -> recreate B, wait 200.
# If a step fails, the other container keeps serving and the script stops.
#
# Usage:
#   ~/resume-builder-frontend/fe-deploy.sh               build current frontend checkout (working tree of the checked-out branch;
#                                                        run git -C ~/resume-builder-frontend pull first) + rolling restart
#   --branch BR / FE_BRANCH=BR   the branch you mean to build; without it any branch other than staging gets a loud warning and a
#                                real run asks you to type yes (or needs --yes)
#   ~/resume-builder-frontend/fe-deploy.sh --no-build    rolling restart on the existing :latest image
#   ~/resume-builder-frontend/fe-deploy.sh --rollback [--to TAG]   retag :prev (or TAG, or else the newest keep-rollback-* tag) as
#                                                        :latest, then rolling restart (no build)
#   --no-cleanup  with any deploy: skip the post-deploy image cleanup and buildx prune (tests on a shared host)
#   ~/resume-builder-frontend/fe-deploy.sh --cleanup-only [--dry-run]   only run the image/cache cleanup (or just print it)
#   --dry-run with ANY mode prints every command the whole flow would run (tag, build, recreate A/B, cleanup) and changes nothing.
# Rollback tags: each build shifts :rollback-1 -> :rollback-2, :prev -> :rollback-1, running -> :prev.
# AUTO CLEANUP (approved by Muhammad 2026-12-10): after BOTH A and B are healthy (build / --no-build
# only, never after a failure or --rollback) old resume-builder-frontend images are removed by ID,
# keeping :latest :prev :rollback-1 :rollback-2, every keep-* and slim-* tag and every image used by any container; then the
# buildx "devops" cache is trimmed to 2 GB. Cleanup errors are only warnings.
# Old single-container script (fe-deploy.sh.bak-zdt-20261210045138): no longer in ~
# =============================================================================
set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
FRONTEND_REPO=${FRONTEND_REPO:-$SCRIPT_DIR}          # the repo this script lives in
BASE_DIR=${BASE_DIR:-$(dirname "$FRONTEND_REPO")}
RB_LAYOUT=${RB_LAYOUT:-$BASE_DIR/stack/layout.env}
IMG=resume-builder-frontend
HEALTH_WAIT=${HEALTH_WAIT:-90}
CTR_PREFIX=""; FE_A_PORT=3000; FE_B_PORT=3001; P=resume-builder
if [[ -z ${FE_LAYOUT:-} ]]; then
  if [[ -f $RB_LAYOUT ]]; then FE_LAYOUT=stack
  elif [[ -f ${ZDT:-$BASE_DIR/zdt/docker-compose.zdt.yml} && -f ${BACKEND_REPO:-$BASE_DIR/resume-builder-backend}/deploy/docker-compose.prod.yml ]]; then FE_LAYOUT=live
  else echo "ERROR: no layout: neither $RB_LAYOUT (run the backend's deploy/stack/setup-server.sh) nor the legacy ~/zdt layout" >&2; exit 1; fi
fi
case $FE_LAYOUT in
  stack)
    # BACKEND_DIR comes from layout.env; the compose file and the db/redis guard live in the backend repo
    BACKEND_DIR=$(awk -F= '$1=="BACKEND_DIR"{print $2}' "$RB_LAYOUT")
    [[ -f $BACKEND_DIR/deploy/stack/stack-lib.sh ]] || { echo "ERROR: $BACKEND_DIR/deploy/stack/stack-lib.sh not found" >&2; exit 1; }
    # shellcheck source=/dev/null
    . "$BACKEND_DIR/deploy/stack/stack-lib.sh"
    rb_load_layout "$RB_LAYOUT" || exit 1
    [[ "$FRONTEND_DIR" -ef "$FRONTEND_REPO" ]] || echo "WARNING: layout FRONTEND_DIR=$FRONTEND_DIR is not this repo ($FRONTEND_REPO)" >&2
    export FRONTEND_DIR=$FRONTEND_REPO
    P=$RB_PROJECT
    C=("${RB_C[@]}") ;;
  live)
    BACKEND_REPO=${BACKEND_REPO:-$BASE_DIR/resume-builder-backend}
    D=$BACKEND_REPO/deploy
    ZDT=${ZDT:-$BASE_DIR/zdt/docker-compose.zdt.yml}
    C=(docker compose --project-name "$P" --project-directory "$D" --env-file "$BACKEND_REPO/.env" -f "$D/docker-compose.prod.yml" -f "$ZDT") ;;
  *) echo "FE_LAYOUT must be stack or live" >&2; exit 1 ;;
esac
FE_A=${CTR_PREFIX}fe-a; FE_B=${CTR_PREFIX}fe-b

log() { echo "[$(TZ=Asia/Karachi date '+%F %T PKT')] $*"; }
die() { log "ERROR: $*"; exit 1; }

MODE=build
DRY=0
YES=0
NO_CLEANUP=${NO_CLEANUP:-0}   # --no-cleanup: skip the post-deploy image cleanup + buildx prune (sandbox/test runs on a shared host)
ROLLBACK_TAG=""
FE_BRANCH=${FE_BRANCH:-}; SRC_BRANCH=${FE_BRANCH:+env FE_BRANCH}   # the branch you mean to deploy (default: staging is expected)
while (( $# )); do
  a=$1; shift
  case "$a" in
    --no-build) MODE=nobuild ;;
    --rollback) MODE=rollback ;;
    --cleanup-only) MODE=cleanup ;;
    --no-cleanup) NO_CLEANUP=1 ;;
    --dry-run) DRY=1 ;;
    --yes) YES=1 ;;
    --branch) (( $# )) || die "--branch needs a branch name"; FE_BRANCH=$1; SRC_BRANCH="flag --branch"; shift ;;
    --to) (( $# )) || die "--to needs a tag (e.g. keep-rollback-20261214)"; ROLLBACK_TAG=$1; shift ;;
    *) die "unknown option $a (use --no-build, --rollback [--to TAG], --cleanup-only, --dry-run, --branch BR, --yes)" ;;
  esac
done
[[ -z $ROLLBACK_TAG || $MODE == rollback ]] || die "--to only goes with --rollback"

# run: execute, or in --dry-run only print the command.
run() { if (( DRY )); then log "DRY-RUN would run: $*"; else "$@"; fi; }
# cup [--force-recreate] SERVICE: start/recreate one frontend. stack layout: guarded rb_up (never db/redis).
cup() {
  local fr=(); [[ $1 == --force-recreate ]] && { fr=(--force-recreate); shift; }
  if [[ $FE_LAYOUT == stack ]]; then
    if (( DRY )); then rb_up --dry "${fr[@]}" "$1" | while read -r l; do log "$l"; done; return 0; fi
    rb_up "${fr[@]}" "$1"
  else
    run "${C[@]}" up -d --no-deps --no-build "${fr[@]}" "$1"
  fi
}

# Only one deploy at a time.
if (( DRY == 0 )); then
  LOCK=/tmp/fe-deploy.lock; if [[ $FE_LAYOUT == stack ]]; then mkdir -p "$STACK_DIR/run"; LOCK=$STACK_DIR/run/fe-deploy.lock; fi
  exec 9>"$LOCK"
  flock -n 9 || die "another fe-deploy.sh is already running"
fi
# stack layout: no deploy while an adoption is half done; the new frontends call the API through the nginx loopback listener
if [[ $FE_LAYOUT == stack ]] && [[ $MODE != cleanup ]]; then
  pending=$(rb_adopt_pending); [[ -z $pending ]] || die "an adoption or restore is unresolved ($pending): run $BACKEND_DIR/deploy/stack/adopt.sh --layout $RB_LAYOUT --recover first"
  if [[ $MODE != rollback ]] && ! rb_ssr_ready; then
    if (( DRY )); then log "WARNING: SSR API listener $BACKEND_INTERNAL_URL/health does not answer (a real run would refuse)"
    else die "SSR API listener $BACKEND_INTERNAL_URL/health does not answer: the new frontends would have no API for server-side calls. Install it: $BACKEND_DIR/deploy/stack/setup-server.sh --steps nginx-ssr"; fi
  fi
fi

code() { curl -s -o /dev/null --max-time 5 -w '%{http_code}' "http://127.0.0.1:$1/" || true; }

wait_200() { # port name
  local port=$1 name=$2 t=0 c=""
  if (( DRY )); then log "DRY-RUN: would wait up to ${HEALTH_WAIT}s for $name (:$port) to return 200"; return 0; fi
  while (( t < HEALTH_WAIT )); do
    c=$(code "$port")
    if [[ $c == 200 ]]; then log "$name (:$port) is healthy (200) after ${t}s"; return 0; fi
    sleep 2; t=$((t+2))
  done
  log "$name (:$port) did not return 200 within ${HEALTH_WAIT}s (last: $c)"
  return 1
}

rollback_hint() {
  log "ROLLBACK (old image): $FRONTEND_REPO/fe-deploy.sh --rollback"
  log "  (= docker tag $IMG:prev $IMG:latest && $FRONTEND_REPO/fe-deploy.sh --no-build)"
}

roll() { # service port other_port other_name
  local svc=$1 port=$2 oport=$3 oname=$4
  [[ $(code "$oport") == 200 ]] || die "$oname (:$oport) is not serving 200, refusing to restart $svc"
  log "recreating $svc (:$port) while $oname (:$oport) serves traffic"
  cup --force-recreate "$svc"
  if ! wait_200 "$port" "$svc"; then
    log "ABORT: $svc is unhealthy; $oname (:$oport) is still serving the site."
    log "logs: docker logs --tail 100 $([[ $svc == frontend-b ]] && echo "$FE_B" || echo "$FE_A")"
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
  for t in $(docker images --format '{{.Tag}}' "$IMG" 2>/dev/null | grep -E '^(keep|slim)-' || true); do   # keep-* and slim-* tags are never removed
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
               -f "label=com.docker.compose.project=$P" -f label=com.docker.compose.service=frontend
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

log "mode=$MODE layout=$FE_LAYOUT$([[ $DRY == 1 ]] && echo ' (DRY RUN: nothing is changed)')"
log "before: A=$(code "$FE_A_PORT") B=$(code "$FE_B_PORT")"
FAIL=0
# captured first: "config --services | grep -q" fails at random under pipefail (grep exits early -> SIGPIPE in compose)
SERVICES_DEFINED=""
[[ $MODE == rollback ]] || SERVICES_DEFINED=$("${C[@]}" config --services 2>/dev/null || true)
if [[ $MODE != rollback ]] && ! grep -qx frontend-b <<<"$SERVICES_DEFINED"; then
  log "PRE-FLIGHT FAILED: compose ($FE_LAYOUT layout) does not define service frontend-b"; FAIL=1
fi

# Rollback point of the image: --to TAG, else :prev, else the newest keep-rollback-* tag.
rollback_src() {
  local t
  if [[ -n $ROLLBACK_TAG ]]; then [[ -n $(id_of "$IMG:$ROLLBACK_TAG") ]] && echo "$ROLLBACK_TAG"; return 0; fi
  [[ -n $(id_of "$IMG:prev") ]] && { echo prev; return 0; }
  t=$(docker images --format '{{.CreatedAt}}|{{.Tag}}' "$IMG" 2>/dev/null | { grep -E '[|]keep-rollback-' || true; } | sort -r | awk -F'|' 'NR==1{print $2}')
  [[ -n $t ]] && echo "$t"
  return 0
}

if [[ $MODE == rollback ]]; then
  SRC=$(rollback_src)
  if [[ -z $SRC ]]; then
    log "no rollback point for $IMG (no :prev, no keep-rollback-* tag${ROLLBACK_TAG:+, no :$ROLLBACK_TAG}): nothing to roll back"
    (( DRY )) && exit 0; exit 1
  fi
  log "retag $IMG:$SRC ($(id_of "$IMG:$SRC" | cut -c8-19)) -> $IMG:latest"
  run docker tag "$IMG:$SRC" "$IMG:latest"
elif [[ $MODE == build ]]; then
  # Rollback point: the image A (container fe-a) is running right now.
  CUR=$(docker inspect -f '{{.Image}}' "$FE_A" 2>/dev/null || id_of "$IMG:latest")
  [[ -n $CUR ]] || { log "PRE-FLIGHT FAILED: no running $FE_A and no $IMG:latest: no rollback point to save"; FAIL=1; }
  [[ -f $FRONTEND_REPO/Dockerfile ]] || { log "PRE-FLIGHT FAILED: $FRONTEND_REPO/Dockerfile not found"; FAIL=1; }
  if (( FAIL )); then log "STOP: a pre-flight check failed (see PRE-FLIGHT FAILED above); nothing was changed$([[ $DRY == 1 ]] && echo ' (this is what a real run would do too)')"; exit 1; fi
  # Source = the working tree of the checked-out branch: show it, and guard against deploying the wrong checkout.
  BR=$(git -C "$FRONTEND_REPO" symbolic-ref --short -q HEAD 2>/dev/null || echo "detached HEAD")
  HEADSHA=$(git -C "$FRONTEND_REPO" rev-parse --short HEAD)
  GST=$(git -C "$FRONTEND_REPO" status --porcelain --untracked-files=all 2>/dev/null || true)   # untracked non-ignored files are built too (COPY . .)
  NDIRTY=0; NUNTR=0
  if [[ -n $GST ]]; then NDIRTY=$(grep -c -v '^??' <<<"$GST" || true); NUNTR=$(grep -c '^??' <<<"$GST" || true); fi
  log "plan frontend: working tree of $FRONTEND_REPO, branch $BR = $HEADSHA [${SRC_BRANCH:-checked-out branch; staging expected}]$([[ $NDIRTY != 0 || $NUNTR != 0 ]] && echo ", $NDIRTY uncommitted change(s) + $NUNTR untracked file(s) WILL be built")"
  if [[ -n $FE_BRANCH ]]; then
    [[ $BR == "$FE_BRANCH" ]] || die "checked-out branch is '$BR', but $SRC_BRANCH says '$FE_BRANCH'; nothing was changed"
  elif [[ $BR != staging ]]; then
    log "WARNING: !!! the frontend would be built from '$BR' ($HEADSHA), NOT staging (only because it is checked out in $FRONTEND_REPO)."
    log "WARNING: !!! Wrong checkout? To mean it: FE_BRANCH=$BR (or --branch $BR)."
    if (( DRY )); then log "WARNING: DRY-RUN: a real run would ask you to type yes here (or need --yes)"
    elif (( YES )); then log "--yes given: continuing"
    else
      [[ -t 0 ]] || die "not confirmed: no terminal to ask; pass --yes or --branch $BR. Nothing was changed."
      read -r -p "Type yes to build the frontend from $BR: " ANS
      [[ $ANS == yes ]] || die "not confirmed; nothing was changed"
    fi
  fi
  OLDPREV=$(id_of "$IMG:prev")
  if [[ -n $OLDPREV && $OLDPREV != "$CUR" ]]; then   # rotate: rollback-1 -> rollback-2, prev -> rollback-1
    R1=$(id_of "$IMG:rollback-1")
    [[ -n $R1 && $R1 != "$OLDPREV" ]] && run docker tag "$R1" "$IMG:rollback-2"
    run docker tag "$OLDPREV" "$IMG:rollback-1"
    log "rotated rollback tags: rollback-1=${OLDPREV:7:12} rollback-2=$(id_of "$IMG:rollback-2" | cut -c8-19)"
  fi
  run docker tag "$CUR" "$IMG:prev"
  log "tagged current image ${CUR:7:12} as $IMG:prev"
  FE_GIT_SHA=$(git -C "$FRONTEND_REPO" rev-parse HEAD)
  export FE_GIT_SHA
  log "building frontend (FE_GIT_SHA=${FE_GIT_SHA:0:7})"
  run "${C[@]}" build frontend
  (( DRY )) || log "built $IMG:latest = $(docker image inspect -f '{{.Id}}' $IMG:latest | cut -c8-19)"
fi

# B may be missing (e.g. after a full deploy.sh run, which removes it as an orphan): start it first.
if [[ $(code "$FE_B_PORT") != 200 ]]; then
  log "frontend-b (:$FE_B_PORT) is not serving; starting it first"
  cup frontend-b
  wait_200 "$FE_B_PORT" frontend-b || { log "ABORT: frontend-b did not start; A untouched."; rollback_hint; exit 1; }
fi

roll frontend "$FE_A_PORT" "$FE_B_PORT" frontend-b
(( DRY )) || sleep 6   # let nginx's fail_timeout (5s) for A expire before B goes down
roll frontend-b "$FE_B_PORT" "$FE_A_PORT" frontend

log "done: A=$(code "$FE_A_PORT") B=$(code "$FE_B_PORT"), image $(docker image inspect -f '{{.Id}}' $IMG:latest | cut -c8-19)"
docker ps --filter "name=^${CTR_PREFIX}fe-" --format '  {{.Names}}  {{.Image}}  {{.Status}}'

# Both A and B passed their health checks (any failure exited above). No cleanup after --rollback.
if [[ $MODE != rollback ]]; then
  if [[ $NO_CLEANUP == 1 ]]; then log "cleanup skipped (--no-cleanup)"; else cleanup "$DRY" || warn "cleanup failed (deploy itself succeeded)"; fi
fi
if (( DRY )); then log "DRY-RUN finished: nothing was changed, all pre-flight checks passed"; else log "deploy finished OK"; fi
