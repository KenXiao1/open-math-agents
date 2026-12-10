#!/usr/bin/env bash
# Stage pinned read-only dependencies, then run in existing socket-denied isolation.
set -euo pipefail
A=$(cd -- "$(dirname -- "$0")" && pwd -P)
W=$(realpath -- "${1:?pass full frozen workspace}")
MODE=${2:-portfolio}
[[ $MODE = portfolio || $MODE = simulate || $MODE = test || $MODE = category-test || $MODE = category-case || $MODE = make-fixture || $MODE = operator-portfolio || $MODE = operator-simulate ]] || exit 2
(cd "$W"; sha256sum --strict -c "$A/DEPENDENCIES.sha256" >/dev/null)
T=$(mktemp -d)
trap 'rm -fr -- "$T"' EXIT
mkdir -p "$T"/{assurance,valuation/frozen,valuation/exact/baseline}
cp "$W"/checker-v4/assurance/{isolate.sh,socket-deny.bpf} "$T/assurance/"
cp "$W"/valuation-policy-reference/collective.mjs "$T/valuation/frozen/"
cp "$W"/scoring-completion-v2/policy/scoring.mjs "$T/valuation/frozen/"
cp "$W"/scoring-completion-v4/support/support.py "$T/valuation/frozen/"
cp "$W"/scoring-completion-v5/fractional/{arith.mjs,allocation.mjs} "$T/valuation/exact/"
cp "$W"/scoring-completion-v5/fractional/baseline/apportion.mjs "$T/valuation/exact/baseline/"
cp "$A"/{wire.mjs,assays.mjs,finite-obligations.mjs,mathematical-comparators.mjs,execution-comparators.mjs,review-comparators.mjs,category-contracts.mjs,evidence.mjs,support_runner.py,run-private.py,effect-transition.mjs,proposed-policy.mjs,valuation.mjs,portfolio.mjs,main.mjs} "$T/valuation/"
if [[ $MODE = test ]]; then
 cp "$A"/{fixtures.mjs,test.mjs,more-controls.mjs} "$T/valuation/"
 bash "$T/assurance/isolate.sh" python valuation/run-private.py test
elif [[ $MODE = category-test || $MODE = category-case ]]; then
 if [[ $MODE = category-case ]]; then
  [[ $# = 3 && $3 =~ ^[A-F][0-9]{2}(-[a-z0-9-]+)?$ ]] || exit 2
 else
  [[ $# = 2 || $# = 3 && $3 =~ ^[A-F]$ ]] || exit 2
 fi
 cp "$A"/{fixtures.mjs,more-controls.mjs,category-fixtures.mjs,mathematical-fixtures.mjs,technical-fixtures.mjs,category-acceptance.mjs,versioned-cases.mjs} "$T/valuation/"
 bash "$T/assurance/isolate.sh" python valuation/run-private.py "$MODE" "${@:3}"
elif [[ $MODE = make-fixture ]]; then
 cp "$A"/{fixtures.mjs,make-local-fixture.mjs} "$T/valuation/"
 bash "$T/assurance/isolate.sh" node valuation/make-local-fixture.mjs
elif [[ $MODE = operator-portfolio || $MODE = operator-simulate ]]; then
 # Read separately custody-checked public keys and current-cut commitment at the operator boundary.
 # Only the operator's separately obtained SHA can select that file; the candidate has no trust slot.
 [[ $# = 5 || $# = 6 ]] || { echo 'HOLD: supply installed public trust file, external SHA, and separate candidate bytes' >&2; exit 2; }
 [[ "$4" =~ ^[a-f0-9]{64}$ && -f "$3" && -f "$5" ]] || exit 2
 [[ $(stat -c '%s' -- "$3") -le 64000 && $(stat -c '%s' -- "$5") -le 1000000 ]] || exit 2
 cp -- "$3" "$T/valuation/installed-public-trust.json"
 cp -- "$5" "$T/valuation/candidate-evidence.json"
 [[ $(sha256sum -- "$T/valuation/installed-public-trust.json" | cut -d' ' -f1) = "$4" ]] || { echo 'HOLD: exact installed trust not independently pinned' >&2; exit 2; }
 bash "$T/assurance/isolate.sh" python valuation/run-private.py "$MODE" "${@:6}"
else
 cp "$A/main.mjs" "$T/valuation/"
 fixture="${LTS_PRIVATE_SCORING_FIXTURE:-$A/private/local-fixture.json}"
 (cd "$A"; sha256sum -c FIXTURE.sha256 >/dev/null)
 [[ $(sha256sum -- "$fixture" | cut -d' ' -f1) = $(cut -d' ' -f1 "$A/FIXTURE.sha256") ]] || { echo 'HOLD: identical installed fictional fixture required' >&2; exit 2; }
 cp -- "$fixture" "$T/valuation/local-fixture.json"
 bash "$T/assurance/isolate.sh" python valuation/run-private.py "$MODE"
fi
