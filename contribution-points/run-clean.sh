#!/usr/bin/env bash
# Fresh source archive entrypoint. No dependencies are fetched, no grants supplied here.
set -euo pipefail
umask 077
W=$(cd -P -- "$(dirname -- "$0")" && pwd)
S='scoring-completion-rc/scoring'
if command -v sha256sum >/dev/null; then
  sha256=(sha256sum)
else
  sha256=(shasum -a 256)
fi
(cd "$W"; "${sha256[@]}" --strict -c SHA256SUMS >/dev/null)
case ${1:-} in
  smoke)
    [[ $# = 2 ]] || { echo 'usage: run-clean.sh smoke PG16.16_BIN' >&2; exit 2; }
    exec python3 -B "$W/portable_rc.py" --pg-bin "$2" ;;
  score-test)
    [[ $# = 1 ]] || { echo 'usage: run-clean.sh score-test' >&2; exit 2; }
    exec bash "$W/$S/run.sh" "$W" test ;;
  category-test)
    [[ $# = 1 || $# = 2 && $2 =~ ^[A-F]$ ]] || { echo 'usage: run-clean.sh category-test [FAMILY]' >&2; exit 2; }
    exec bash "$W/$S/run.sh" "$W" category-test "${@:2}" ;;
  category-case)
    [[ $# = 2 ]] || { echo 'usage: run-clean.sh category-case CASE_ID' >&2; exit 2; }
    exec bash "$W/$S/run.sh" "$W" category-case "$2" ;;
  score-components)
    [[ $# = 1 ]] || { echo 'usage: run-clean.sh score-components' >&2; exit 2; }
    exec node --test "$W/$S/policy.test.mjs" "$W/$S/category-components.test.mjs" "$W/$S/mathematical-components.test.mjs" "$W/$S/versioned-effects.test.mjs" ;;
  capture-test)
    [[ $# = 1 ]] || { echo 'usage: run-clean.sh capture-test' >&2; exit 2; }
    exec node --test "$W/checker-capture/qualification.test.mjs" ;;
  score-fixture)
    [[ $# = 1 ]] || { echo 'usage: run-clean.sh score-fixture' >&2; exit 2; }
    exec bash "$W/$S/run.sh" "$W" make-fixture ;;
  linked)
    [[ $# = 2 || $# = 3 ]] || { echo 'usage: run-clean.sh linked PG16.16_BIN [RETAINED_FICTIONAL_PORTFOLIO]' >&2; exit 2; }
    if [[ $# = 3 ]]; then
      exec python3 -B "$W/qualify_rc2_linked.py" --pg-bin "$2" --retained-fictional-portfolio "$3"
    fi
    exec python3 -B "$W/qualify_rc2_linked.py" --pg-bin "$2" ;;
  publisher)
    [[ $# = 2 ]] || { echo 'usage: run-clean.sh publisher PG16.16_BIN' >&2; exit 2; }
    exec python3 -B "$W/recognition-read/qualify.py" --pg-bin "$2" ;;
  linked-publication)
    [[ $# = 2 ]] || { echo 'usage: run-clean.sh linked-publication PG16.16_BIN' >&2; exit 2; }
    exec python3 -B "$W/recognition-read/qualify_linked.py" --pg-bin "$2" ;;
  mixed-ledger)
    [[ $# = 2 ]] || { echo 'usage: run-clean.sh mixed-ledger PG16.16_BIN' >&2; exit 2; }
    exec python3 -B "$W/qualification/mixed-ledger.py" --pg-bin "$2" ;;
  mixed-product)
    [[ $# = 4 ]] || { echo 'usage: run-clean.sh mixed-product PG16.16_BIN PLAN EXTERNAL_SHA256' >&2; exit 2; }
    exec python3 -B "$W/qualification/mixed-product.py" "$2" "$3" "$4" ;;
  recognition-scale)
    [[ $# = 2 ]] || { echo 'usage: run-clean.sh recognition-scale PG16.16_BIN' >&2; exit 2; }
    exec python3 -B "$W/qualification/recognition-scale.py" --pg-bin "$2" ;;
  score-detached)
    [[ $# = 3 && $3 =~ ^[a-f0-9]{64}$ && -f $2 && ! -L $2 ]] || { echo 'HOLD: detached independently reviewed fictional input and exact SHA-256 required' >&2; exit 2; }
    [[ $("${sha256[@]}" -- "$2" | cut -d' ' -f1) = "$3" ]] || { echo 'HOLD: detached fictional input differs' >&2; exit 2; }
    T=$(mktemp -d)
    trap 'rm -fr -- "$T"' EXIT
    cp -R -- "$W/$S" "$T/scoring"
    mkdir -m 700 -- "$T/scoring/private"
    cp -- "$2" "$T/scoring/private/local-fixture.json"
    printf '%s  private/local-fixture.json\n' "$3" > "$T/scoring/FIXTURE.sha256"
    LTS_PRIVATE_SCORING_FIXTURE="$T/scoring/private/local-fixture.json" bash "$T/scoring/run.sh" "$W" portfolio ;;
  operator-score)
    [[ $# = 4 || $# = 5 ]] || { echo 'HOLD: supply installed public trust file, external SHA and separate fictional candidate evidence' >&2; exit 2; }
    exec bash "$W/$S/run.sh" "$W" operator-portfolio "${@:2}" ;;
  native)
    [[ $# = 3 || $# = 4 ]] || { echo 'usage: run-clean.sh native PG16.16_BIN OFFLINE_NODE_MODULES [--verify-only]' >&2; exit 2; }
    [[ $# = 3 || $4 = --verify-only ]] || { echo 'unsupported native startup option' >&2; exit 2; }
    node_path=$(command -v node)
    exec python3 -B "$W/serve_rc.py" --pg-bin "$2" --node-modules "$3" --node "$node_path" ${4:---verify-only} ;;
  *) echo 'Usage: run-clean.sh {smoke|score-test|category-test|category-case|score-components|capture-test|score-fixture|linked|publisher|linked-publication|mixed-ledger|mixed-product|recognition-scale|score-detached|operator-score|native}' >&2; exit 2 ;;
esac
