#!/usr/bin/env bash
set -euo pipefail
umask 077

root=$(cd -P -- "$(dirname -- "$0")/.." && pwd)
if [[ $# != 1 || $(uname -s) != Darwin || ! -x /usr/bin/sandbox-exec ]]; then
  echo "Usage on macOS: bash team-review/start-macos.sh /absolute/path/to/PostgreSQL-16.16/bin" >&2
  exit 2
fi
pg_bin=$1
node=$(command -v node)
npm=$(command -v npm)
python=$(command -v python3)
"$python" -c 'import sys; sys.exit(sys.version_info < (3, 11))' || { echo "Python 3.11 or newer is required. Put it on PATH before Apple system Python." >&2; exit 2; }
[[ $node = /* && $pg_bin = /* && -x "$pg_bin/postgres" ]]
[[ $("$pg_bin/postgres" --version) = "postgres (PostgreSQL) 16.16"* ]] || {
  echo "A complete PostgreSQL 16.16 distribution is required." >&2
  exit 2
}
"$node" -e 'if (Number(process.versions.node.split(".")[0]) < 22) process.exit(1)'
port=${LTS_TEAM_NATIVE_PORT:-19466}
reviewer_port=${LTS_TEAM_REVIEW_PORT:-19467}
[[ $port =~ ^[1-9][0-9]{3,4}$ && $reviewer_port =~ ^[1-9][0-9]{3,4}$ && $port != "$reviewer_port" && $port -le 65535 && $reviewer_port -le 65535 ]]
for listener in "$port" "$reviewer_port"; do
  if /usr/sbin/lsof -nP -iTCP:"$listener" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port $listener is already in use. Set LTS_TEAM_NATIVE_PORT and LTS_TEAM_REVIEW_PORT to unused loopback ports." >&2
    exit 2
  fi
done
cd "$root"
shasum -a 256 -c SHA256SUMS >/dev/null
git rev-parse --verify HEAD >/dev/null
[[ -z $(git status --porcelain --untracked-files=all) ]] || { echo "Use a clean review checkout." >&2; exit 2; }

run=$(mktemp -d /private/tmp/lts-team-review.XXXXXXXX)
echo "Review files: $run"
upstream_commit=06d0a51e5888c97e1ca6e5ffca8090ed76a07d62
upstream_tree=e9565946d2f8641a3c2a1625ee934b6c07a5aa5f
if [[ -n ${LTS_TEAM_DEPS:-} ]]; then
  deps=$(cd -P -- "$LTS_TEAM_DEPS" && pwd)
else
  deps="$run/deps"
  mkdir -p "$deps/locked"
  git init --bare -q "$deps/upstream"
  echo "Fetching the pinned public native application and locked dependencies."
  git -C "$deps/upstream" fetch --no-tags --depth=1 https://github.com/lefttosolve2/open-math-agents.git "$upstream_commit"
  for file in package.json package-lock.json; do
    git -C "$deps/upstream" show "$upstream_commit:$file" > "$deps/locked/$file"
  done
  (
    cd "$deps/locked"
    echo '6d54b248b4dcdae52984a37c012010567821c97a03299144beb25d4f6c944305  package-lock.json' | shasum -a 256 -c -
    "$npm" ci --ignore-scripts --include=dev --no-audit --no-fund --registry https://registry.npmjs.org
    PLAYWRIGHT_BROWSERS_PATH="$deps/webkit" "$node" node_modules/playwright/cli.js install webkit
  )
fi
[[ $(GIT_NO_LAZY_FETCH=1 git -C "$deps/upstream" rev-parse "$upstream_commit^{tree}") = "$upstream_tree" ]]
[[ -f "$deps/locked/node_modules/playwright/package.json" && -d "$deps/webkit" ]]

db="$run/public-history.sqlite"
"$python" -B "$root/team-history/rebuild.py" "$db"
db_pin=$(shasum -a 256 "$db" | cut -d' ' -f1)
native_pid=
gateway_pid=
stop() {
  if [[ -n "$gateway_pid" ]]; then kill "$gateway_pid" 2>/dev/null || true; fi
  if [[ -n "$native_pid" ]]; then kill "$native_pid" 2>/dev/null || true; fi
  if [[ -n "$gateway_pid" ]]; then wait "$gateway_pid" 2>/dev/null || true; fi
  if [[ -n "$native_pid" ]]; then wait "$native_pid" 2>/dev/null || true; fi
}
trap stop EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
env -u LTS_HISTORICAL_COVERAGE_FILE -u LTS_HISTORICAL_COVERAGE_SHA256 \
  LTS_NATIVE_PYTHON="$python" LTS_ENABLE_CONTRIBUTION_POINTS=1 LTS_RETAIN_FINAL_ACTIVATION=1 \
  LTS_PUBLIC_RECONSTRUCTION_DB="$db" LTS_PUBLIC_RECONSTRUCTION_SHA256="$db_pin" \
  bash "$root/native-site/stage-macos.sh" "$deps/upstream" "$deps/locked/node_modules" "$node" "$port" - "$pg_bin" --exercise-integrated-launch \
  > "$run/native-stage.log" 2>&1 &
native_pid=$!
echo "Building isolated native site and generating new fictional review authorities."
for ((attempt=0; attempt<600; attempt++)); do
  if grep -q '^Native application:' "$run/native-stage.log" 2>/dev/null; then break; fi
  if ! kill -0 "$native_pid" 2>/dev/null; then tail -20 "$run/native-stage.log" >&2; exit 1; fi
  sleep 1
done
if ! grep -q '^Native application:' "$run/native-stage.log"; then tail -20 "$run/native-stage.log" >&2; exit 1; fi
stage=$(sed -n 's/^Private staging directory: //p' "$run/native-stage.log")
[[ $stage = /private/tmp/lts-native-review.* && -f "$stage/sandbox.sb" ]]
sandbox() {
  /usr/bin/env -i HOME="$stage/home" TMPDIR="$stage/tmp" PATH="$(dirname "$node"):/usr/bin:/bin" \
    PLAYWRIGHT_BROWSERS_PATH="$deps/webkit" /usr/bin/sandbox-exec -f "$stage/sandbox.sb" "$@"
}
"$node" --input-type=module -e 'console.log((await import("node:crypto")).randomBytes(32).toString("base64url"))' > "$run/password.txt"
(
  exec /usr/bin/env -i HOME="$stage/home" TMPDIR="$stage/tmp" PATH="$(dirname "$node"):/usr/bin:/bin" \
    /usr/bin/sandbox-exec -f "$stage/sandbox.sb" "$node" "$root/native-site/preview/local-gateway.mjs" \
    "$port" "$reviewer_port" "$run/password.txt"
) > "$run/gateway.log" 2>&1 &
gateway_pid=$!

sandbox "$node" "$root/native-site/qualify-integrated-launch.mjs" "$stage/app" \
  "http://127.0.0.1:$port" "$stage/launch-evidence"
[[ $(/usr/bin/curl -q --noproxy '*' -sS -o /dev/null -w '%{http_code}' "http://127.0.0.1:$reviewer_port/") = 401 ]]

echo "Protected review: http://127.0.0.1:$reviewer_port/"
echo "Username: reviewer"
echo "Fresh password file: $run/password.txt"
echo "Public history: http://127.0.0.1:$reviewer_port/points/reconstruction"
echo "Qualification evidence: $stage/launch-evidence"
echo "Leave this terminal running while you review. Ctrl+C stops the preview."
wait "$native_pid"
