#!/usr/bin/env bash
# A merge that landed although the merge call failed (GMRC=1: a 5xx/timeout answer, a refused retry) is recognised by
# its own landed commit on main, as for GMRC=2, and is not told "someone else's proof was merged first"
# (tools/verdict_one.sh, ONMAIN; 9 Dec: #236381 #236388 #236400 #236405 #236415 merged and left uncredited).
# Another pull request's commit adding the same file still keeps the rule outcome.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
v="$root/tools/verdict_one.sh"
D=$(mktemp -d); trap 'rm -rf "$D"' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
# The block from the main read to the merged/rule decision.
awk '/^      ONMAIN=0$/{f=1} f && /^      if \[ "\$MERGED" = 1 \]; then$/{exit} f{print}' "$v" > "$D/block.sh"
grep -q 'merged by git (earlier grouped push)' "$D/block.sh"
grep -q '^      elif \[ "\$GMRC" = 2 \] || \[ "\$ONMAIN" = 1 \]; then$' "$v"
# Origin: main with one merge commit per case.
git init -q --bare -b main "$D/origin.git"
git clone -q "$D/origin.git" "$D/w" 2>/dev/null
cd "$D/w"; mkdir -p statements; echo base > README; git add -A; git commit -qm base; git push -q origin main 2>/dev/null
mkhead() {  # $1 file; prints a head commit (a branch off main adding the file)
  git checkout -q -b "h$RANDOM" main; echo "x $1" > "$1"; git add -A; git commit -qm "add $1"; git rev-parse HEAD
}
H7=$(mkhead statements/a.lean); git checkout -q main
git merge -q --no-ff "$H7" -m "a (#7)"
H8=$(mkhead statements/b.lean); git checkout -q main
git merge -q --no-ff "$H8" -m "b (#9)"   # another pull request's landing of b.lean
git push -q origin main 2>/dev/null
cd "$D"; git clone -q "$D/origin.git" base 2>/dev/null; git clone -q --mirror "$D/origin.git" graph 2>/dev/null
run() {  # VAR=value...; prints MERGED, ONMAIN and whether the rule outcome would be taken
  ( cd "$D"; rm -f merged-earlier.flag
    MERGED=0 GMRC=1 MODE=new REPO=o/r HEAD_GRAPH="$D/graph"
    for kv in "$@"; do eval "$kv"; done
    gh() { [[ $* == *"contents/$FPATH?ref=main"* ]] && git -C "$D/base" cat-file -e "origin/main:$FPATH" 2>/dev/null; }
    main_graph() { git -C "$D/graph" fetch -q origin 2>/dev/null || true; }
    source "$D/block.sh" > /dev/null
    rule=no; if [ "$MERGED" = 0 ] && { [ "$GMRC" = 2 ] || [ "$ONMAIN" = 1 ]; }; then rule=yes; fi
    echo "$MERGED $ONMAIN $rule" )
}
# The case of 9 Dec: the merge call failed, the merge landed: merged, no "merged first".
[[ $(run PR=7 FPATH=statements/a.lean HEAD_SHA=$H7) == "1 1 no" ]]
# GMRC=2 (the git merge's "already on main"): unchanged, recognised.
[[ $(run PR=7 FPATH=statements/a.lean HEAD_SHA=$H7 GMRC=2) == "1 0 no" ]]
# Someone else's landing of the file (other PR number): the rule outcome stays.
[[ $(run PR=8 FPATH=statements/b.lean HEAD_SHA=$H8) == "0 1 yes" ]]
# Same PR number but another head: the rule outcome stays.
[[ $(run PR=9 FPATH=statements/b.lean HEAD_SHA=$H7) == "0 1 yes" ]]
# File not on main and the merge failed: neither (the retry path), no main-graph walk.
[[ $(run PR=7 FPATH=statements/c.lean HEAD_SHA=$H7) == "0 0 no" ]]
# A replacement never takes the new-file rule.
[[ $(run PR=7 FPATH=statements/a.lean HEAD_SHA=$H7 MODE=replace) == "0 0 no" ]]
# Already merged by the merge call: nothing read.
[[ $(run PR=7 FPATH=statements/a.lean HEAD_SHA=$H7 MERGED=1) == "1 0 no" ]]
echo "test_merger_landed_own_file: ok"
