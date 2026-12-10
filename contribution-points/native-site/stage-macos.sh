#!/usr/bin/env bash
# Disposable native reproduction. Does not fetch, deploy or use existing service credentials.
set -euo pipefail
umask 077
if [[ $# -lt 4 || ( $# -gt 7 && $# -ne 9 && $# -ne 12 ) ]]; then
  echo 'usage: stage-macos.sh LOCAL_UPSTREAM_GIT OFFLINE_NODE_MODULES ABSOLUTE_NODE PORT [DETACHED_COHORT|-] [ABSOLUTE_PG16_BIN] [--exercise-transitions | --exercise-activation | --exercise-integrated-launch | --scorer-handoff PORTFOLIO ALLOCATION_PLAN ALLOCATION_SHA RECOGNITION_PLAN RECOGNITION_SHA | --mixed-handoff PLAN PLAN_SHA]' >&2
  exit 2
fi
here=$(cd -P -- "$(dirname -- "$0")" && pwd)
source_git=$(cd -P -- "$1" && pwd)
modules=$(cd -P -- "$2" && pwd)
node=$3
python=${LTS_NATIVE_PYTHON:-python3}
if [[ $python != python3 && ( $python != /* || ! -x $python ) ]]; then
  echo 'LTS_NATIVE_PYTHON must be an absolute executable path.' >&2
  exit 2
fi
port=$4
cohort=${5:-}
if [[ $cohort = - ]]; then cohort=; fi
recognition_pg=${6:-}
recognition_mode=${7:-}
contribution_points=${LTS_ENABLE_CONTRIBUTION_POINTS:-0}
[[ $contribution_points = 0 || $contribution_points = 1 ]] || { echo 'Set LTS_ENABLE_CONTRIBUTION_POINTS to 0 or 1.' >&2; exit 2; }
recognition_args=()
case $recognition_mode in
  '') [[ $# -le 6 ]] ;;
  --exercise-transitions|--exercise-activation|--exercise-integrated-launch) [[ $# = 7 && -n $recognition_pg ]] ;;
  --scorer-handoff)
    [[ $# = 12 && -n $recognition_pg && $8 = /* && $9 = /* && ${11} = /* ]]
    recognition_args=(--portfolio "$8" --allocation-plan "$9" --plan-sha256 "${10}"
      --recognition-plan "${11}" --recognition-sha256 "${12}") ;;
  --mixed-handoff)
    [[ $# = 9 && -n $recognition_pg && $8 = /* && $9 =~ ^[a-f0-9]{64}$ ]]
    recognition_args=(--mixed-plan "$8" --mixed-plan-sha256 "$9") ;;
  *) echo 'Unrecognized private recognition mode' >&2; exit 2 ;;
esac
commit=06d0a51e5888c97e1ca6e5ffca8090ed76a07d62
tree=e9565946d2f8641a3c2a1625ee934b6c07a5aa5f
[[ $(uname -s) = Darwin && -x /usr/bin/sandbox-exec && $node = /* && -x $node && $port =~ ^[1-9][0-9]{3,4}$ && $port -le 65535 ]]
[[ $(GIT_NO_LAZY_FETCH=1 /usr/bin/git -C "$source_git" rev-parse "$commit^{tree}") = "$tree" ]]
[[ -f "$modules/vite/bin/vite.js" && -f "$modules/playwright/package.json" ]]

if [[ $recognition_mode = --exercise-activation || $recognition_mode = --exercise-integrated-launch ]]; then
  review_root=$(cd -P -- "$here/.." && pwd)
  checkout=$(GIT_NO_LAZY_FETCH=1 /usr/bin/git -C "$review_root" rev-parse --show-toplevel 2>/dev/null || true)
  candidate=${LTS_ACTIVATION_SOURCE_COMMIT:-}
  if [[ $checkout = "$review_root" ]]; then
    checked_commit=$(GIT_NO_LAZY_FETCH=1 /usr/bin/git -C "$review_root" rev-parse --verify HEAD)
    [[ -z $candidate || $candidate = "$checked_commit" ]] || { echo 'Activation commit differs from the checked out commit.' >&2; exit 1; }
    [[ -z $(GIT_NO_LAZY_FETCH=1 /usr/bin/git -C "$review_root" status --porcelain --untracked-files=all) ]] || { echo 'Activation rehearsal requires a clean source checkout.' >&2; exit 1; }
    candidate=$checked_commit
  fi
  [[ $candidate =~ ^[a-f0-9]{40}$ ]] || { echo 'An exact activation source commit is required for exported review source.' >&2; exit 1; }
  (cd "$review_root"; shasum -a 256 -c SHA256SUMS >/dev/null)
  if [[ $recognition_mode = --exercise-activation ]]; then
    recognition_args=(--activation-review "$candidate")
  else
    recognition_args=(--launch-review-commit "$candidate")
    if [[ ${LTS_RETAIN_FINAL_ACTIVATION:-0} = 1 ]]; then recognition_args+=(--retain-final-read); fi
  fi
fi
stage=$(mktemp -d /private/tmp/lts-native-review.XXXXXXXX)
echo "Private staging directory: $stage"
mkdir -p "$stage"/{app,home,tmp}
app=$stage/app
cat > "$stage/sandbox.sb" <<PROFILE
(version 1)
(allow default)
(deny network*)
(allow network* (local ip "localhost:*"))
(allow network* (remote ip "localhost:*"))
(deny file-write*)
(allow file-write* (subpath "$stage") (literal "/dev/null"))
PROFILE
clean() { env -i HOME="$stage/home" TMPDIR="$stage/tmp" PATH='/usr/local/bin:/usr/bin:/bin' /usr/bin/sandbox-exec -f "$stage/sandbox.sb" "$@"; }
spawn_clean() { exec env -i HOME="$stage/home" TMPDIR="$stage/tmp" PATH='/usr/local/bin:/usr/bin:/bin' /usr/bin/sandbox-exec -f "$stage/sandbox.sb" "$@"; }
worker_pid=
history_pid=
reconstruction_pid=
recognition_pid=
stop() {
  if [[ -n "$worker_pid" ]]; then kill "$worker_pid" 2>/dev/null || true; fi
  if [[ -n "$history_pid" ]]; then kill "$history_pid" 2>/dev/null || true; fi
  if [[ -n "$reconstruction_pid" ]]; then kill "$reconstruction_pid" 2>/dev/null || true; fi
  if [[ -n "$recognition_pid" ]]; then
    kill "$recognition_pid" 2>/dev/null || true
    wait "$recognition_pid" 2>/dev/null || true
  fi
}
trap stop EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
review_coverage=
review_coverage_sha=${LTS_HISTORICAL_COVERAGE_SHA256:-}
review_coverage_file=${LTS_HISTORICAL_COVERAGE_FILE:-}
if [[ -n "$review_coverage_file" || -n "$review_coverage_sha" ]]; then
  [[ $review_coverage_file = /* && -f $review_coverage_file && ! -L $review_coverage_file && $review_coverage_sha =~ ^[a-f0-9]{64}$ ]] || {
    echo 'A local historical coverage manifest and its approved SHA-256 are both required.' >&2; exit 1;
  }
  review_coverage=$(clean "$node" --input-type=module - "$review_coverage_file" "$review_coverage_sha" <<'JS'
import {createHash} from 'node:crypto';
import {readFileSync, statSync} from 'node:fs';
const [file, pin] = process.argv.slice(2);
if (statSync(file).size > 32768) throw new Error('Review coverage manifest exceeds size limit');
const content = readFileSync(file);
if (content.length > 32768 || createHash('sha256').update(content).digest('hex') !== pin) {
  throw new Error('Historical coverage manifest differs from the approved digest');
}
const text = new TextDecoder('utf-8', { fatal: true }).decode(content);
const manifest = JSON.parse(text);
if (manifest.schema !== 'lts-historical-coverage/1' || manifest.nonposting !== true || manifest.coverageStatus !== 'partial') {
  throw new Error('Expected partial nonposting historical coverage');
}
process.stdout.write(content.toString("base64"));
JS
  )
fi
GIT_NO_LAZY_FETCH=1 /usr/bin/git -C "$source_git" archive "$commit" -- app components content data lib proofs public reductions scripts statements types worker LICENSE NOTICE package.json package-lock.json next.config.mjs tsconfig.json | /usr/bin/tar -xf - -C "$app"
(cd "$app"; echo '6d54b248b4dcdae52984a37c012010567821c97a03299144beb25d4f6c944305  package-lock.json' | shasum -a 256 -c -)
cp -cR "$modules" "$app/node_modules"
cp -R "$here/overlay/." "$app/"
cp "$here/local/cloudflare.config.ts" "$here/local/vite.config.ts" "$app/"
cp "$here/local/history-worker.ts" "$app/worker/rc2-local-history.ts"
cp "$here/local/recognition-worker.ts" "$app/worker/rc-local-recognition.ts"
plugins=$app/lib/native-recognition
mkdir -p "$plugins"/{policy-engine,rc2-policy,fractional/baseline}
cp "$here/../website/lib/scoring-replay-lab/rc2-policy-preview.mjs" "$plugins/"
cp "$here/../engine/"{scoring,vectors,collective}.mjs "$plugins/policy-engine/"
cp "$here/../fractional/"{allocation,arith}.mjs "$plugins/fractional/"
cp "$here/../fractional/baseline/apportion.mjs" "$plugins/fractional/baseline/"
cp "$here/../scoring-completion-rc/scoring/"{assays,wire,proposed-policy,finite-obligations,category-contracts,mathematical-comparators,execution-comparators,review-comparators}.mjs "$plugins/rc2-policy/"
[[ ! -e "$app/.env" && ! -e "$app/.dev.vars" ]]
cd "$app"
clean "$node" --input-type=module - <<'JS'
import {readFileSync} from 'node:fs';
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const manifest = json('package.json');
const lock = json('package-lock.json').packages;
for (const name of Object.keys({...manifest.dependencies, ...manifest.devDependencies})) {
  const path = 'node_modules/' + name;
  if (!lock[path] || json(path + '/package.json').version !== lock[path].version) {
    throw new Error('Offline dependency version does not match the pinned lock: ' + name);
  }
}
JS
clean "$node" scripts/build_statements.mjs
clean "$node" scripts/build_data.mjs
origin=
capability=
identity=$(clean "$node" -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))')
if [[ -n "$cohort" ]]; then
  [[ $cohort = /* && -f $cohort && ! -L $cohort ]]
  capability=$(clean "$node" -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))')
  spawn_clean /usr/bin/env LTS_HISTORICAL_CAPABILITY="$capability" "$node" "$here/../historical-replay/serve-local.mjs" "$cohort" > "$stage/history.log" 2>&1 &
  history_pid=$!
  for ((attempt=0; attempt<80; attempt++)); do
    origin=$(head -n 1 "$stage/history.log")
    [[ $origin =~ ^http://127\.0\.0\.1:[1-9][0-9]{3,4}$ ]] && break
    kill -0 "$history_pid" 2>/dev/null || exit 1
    sleep .25
  done
  [[ $origin =~ ^http://127\.0\.0\.1:[1-9][0-9]{3,4}$ ]]
fi
reconstruction_origin=
reconstruction_capability=
reconstruction_db=${LTS_PUBLIC_RECONSTRUCTION_DB:-}
reconstruction_sha=${LTS_PUBLIC_RECONSTRUCTION_SHA256:-}
if [[ -n "$reconstruction_db" || -n "$reconstruction_sha" ]]; then
  [[ $reconstruction_db = /* && -f $reconstruction_db && ! -L $reconstruction_db && $reconstruction_sha =~ ^[a-f0-9]{64}$ ]]
  cp "$reconstruction_db" "$stage/reconstruction.sqlite"
  reconstruction_capability=$(clean "$node" -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))')
  spawn_clean /usr/bin/env LTS_PUBLIC_RECONSTRUCTION_CAPABILITY="$reconstruction_capability" "$python" -B "$here/../public-reconstruction/index.py" serve "$stage/reconstruction.sqlite" "$reconstruction_sha" > "$stage/reconstruction.log" 2>&1 &
  reconstruction_pid=$!
  for ((attempt=0; attempt<100; attempt++)); do
    reconstruction_origin=$(head -n 1 "$stage/reconstruction.log")
    [[ $reconstruction_origin =~ ^http://127\.0\.0\.1:[1-9][0-9]{3,4}$ ]] && break
    kill -0 "$reconstruction_pid" 2>/dev/null || exit 1
    sleep .25
  done
  [[ $reconstruction_origin =~ ^http://127\.0\.0\.1:[1-9][0-9]{3,4}$ ]]
fi
recognition_origin=
recognition_token=
if [[ -n "$recognition_pg" ]]; then
  [[ $recognition_pg = /* && -x "$recognition_pg/postgres" ]]
  endpoint="$stage/recognition-endpoint.json"
  launcher="$here/../recognition-read/run.py"
  if [[ $recognition_mode = --exercise-transitions || $recognition_mode = --exercise-activation ]]; then
    launcher="$here/../qualification/native-transition.py"
  elif [[ $recognition_mode = --exercise-integrated-launch ]]; then
    launcher="$here/../activation/qualify-priority-native.py"
    control="$stage/priority-control"
    mkdir -m 700 "$control"
    recognition_args+=(--control-dir "$control")
  fi
  spawn_clean "$python" -B "$launcher" --pg-bin "$recognition_pg" --endpoint-file "$endpoint" ${recognition_args[@]+"${recognition_args[@]}"} > "$stage/recognition.log" 2>&1 &
  recognition_pid=$!
  for ((attempt=0; attempt<240; attempt++)); do
    [[ -f $endpoint ]] && break
    kill -0 "$recognition_pid" 2>/dev/null || exit 1
    sleep .25
  done
  [[ -f $endpoint && ! -L $endpoint ]]
  recognition_origin=$(clean "$node" -e 'const p=require(process.argv[1]);if(p.profile!=="lts-local-recognition/v1"||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(p.url))process.exit(1);console.log(p.url)' "$endpoint")
  recognition_token=$(clean "$node" -e 'const {token}=require(process.argv[1]);if(!/^[A-Za-z0-9_-]{32,128}$/.test(token))process.exit(1);console.log(token)' "$endpoint")
fi
spawn_clean /usr/bin/env LTS_DEV_CONTRIBUTION_POINTS="$contribution_points" LTS_DEV_STAGE_ID="$identity" LTS_DEV_RECONSTRUCTION_ORIGIN="$reconstruction_origin" LTS_DEV_RECONSTRUCTION_CAPABILITY="$reconstruction_capability" LTS_DEV_HISTORICAL_ORIGIN="$origin" LTS_DEV_HISTORICAL_CAPABILITY="$capability" LTS_DEV_RECOGNITION_ORIGIN="$recognition_origin" LTS_DEV_RECOGNITION_TOKEN="$recognition_token" LTS_DEV_REVIEW_COVERAGE="$review_coverage" LTS_DEV_REVIEW_COVERAGE_SHA="$review_coverage_sha" "$node" node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$port" --strictPort --clearScreen false > "$stage/native.log" 2>&1 &
worker_pid=$!
address="http://127.0.0.1:$port"
check_stage() {
  kill -0 "$worker_pid" 2>/dev/null &&
    [[ $(clean /usr/bin/curl -q --noproxy '*' -fsS --max-time 1 -H "x-lts-local-stage: $identity" "$address/__lts_rc2_stage" 2>/dev/null) = "$identity" ]]
}
for ((attempt=0; attempt<120; attempt++)); do
  kill -0 "$worker_pid" 2>/dev/null || exit 1
  if check_stage; then break; fi
  sleep .25
done
check_stage || { echo 'Could not verify the owned stage. No D1 seed attempted.' >&2; exit 1; }
clean /usr/bin/curl -q --noproxy '*' -fsS --max-time 4 "$address/cdn-cgi/local/explorer/api/d1/database" > "$stage/d1.json"
clean "$node" -e 'const body=require(process.argv[1]);const list=body.result??body;const db=list.find(row=>/catalog/i.test(row.name??row.binding??""))??list[0];if((db?.uuid??db?.id??db?.database_id)!=="00000000-0000-4000-8000-000000000001"||list.length!==1)process.exit(1)' "$stage/d1.json"
clean "$node" scripts/seed_d1.mjs --local "$address" > "$stage/seed-core.log"
check_stage
clean "$node" scripts/seed_d1.mjs --local "$address" --part mo > "$stage/seed-mo.log"
printf 'Native application: %s\nStaged application: %s\n' "$address" "$app"
wait "$worker_pid"
