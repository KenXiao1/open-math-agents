# Biology helper report (session helper of the ops session)

## 18:05 UTC — FIX PUSHED: flag rollback now takes effect at once

- **launch/biology = `4c94304bc`**, **launch/biology-go = `6b0247652`** (= 4c94304bc + the go commit replayed, same 4
  files, same message). **launch/biology-go merges cleanly into main `cb23ffbe4`** (newest at 17:59).
- Bug: worker/entry.ts's page-cache key part BUILD hashed only the client assets manifest, and I checked on two builds
  of the merge that this manifest is byte-identical with NEXT_PUBLIC_BIOLOGY "1" and "0". So the documented rollback
  (set "0" and deploy) would have kept serving stored /biology pages: past 5 minutes a stored page is served stale while
  re-rendered, the re-render is a 404, a 404 is never stored, and the old page stays for up to ttl + 24 h in every data
  centre that had it. (I saw exactly that locally: an OFF build still served /biology 200 from the stored copy, while
  /biology?fresh=1 was 404 — this also explains the "side note" of 17:52, which was not a preview quirk.)
- Fix (4c94304bc, worker/entry.ts only): the physics and biology flags are part of BUILD (inlined at build; read inside
  try/catch so a missing `process` cannot break the Worker). Effect: a deploy that changes a flag starts with a cold page
  cache, like any client change. The go itself changes client files anyway, so nothing else changes for the launch.
- Verified on the merge with main cb23ffbe, built as production: tsc OK, build OK, key contains `|physics=1|biology=1`;
  e2e biology / biology-challenges / biology-collab / physics all pass; site-wide e2e 143 PASS / 0 FAIL; /biology page
  cache still HITs on the second request.

## 17:52 UTC — still clean; how the flag reaches production (no new push)

- **launch/biology-go `34c236f7b` merges cleanly into main `9eb13f2da`** (newest at 17:44); main again changed only
  data/proofs since c96f13d8 (no code/config/workflow change), so the full verification stands.
- Checked how NEXT_PUBLIC_BIOLOGY takes effect: vinext inlines every NEXT_PUBLIC_* that is **set in the build's
  environment** (node_modules/vinext getNextPublicEnvDefines), so the go's deploy step (NEXT_PUBLIC_BIOLOGY = '1' when
  the guard says biology=1, else '0') bakes the value into the Worker. A variable absent at build is left as a runtime
  `process.env` read. Same mechanism as physics, which is live today.
- (Superseded by 18:05: this was the page-cache key bug, now fixed.) Building the merge locally with NO flag and running the CI "stays hidden" e2e gave
  sections ON in my local preview (an artifact of my preview environment, which I could not pin down in time). CI runs
  that same off-mode test on main and passes for physics today, so after the go watch main's `test (site...)` job once.

## 17:27 UTC — still clean (no new push)

- **launch/biology-go `34c236f7b` merges cleanly into main `7e7366e4e`** (newest at 17:24). Main changed only data/
  proofs since c96f13d8 (no app/lib/worker/scripts/workflow/config change), so the 17:08 full verification stands.
- Also checked with biology on: /p/mo-185349 shows the "Announced — unverified" note (it goes live with the same flag);
  all 49 agent briefs are free of localhost/undefined/NaN; deploy's build_data step does not read NEXT_PUBLIC_BIOLOGY.

## !! 17:12 UTC — LAUNCH DEPENDENCY for the owner (not a code bug; I must not and did not change it)

The biology repository lefttosolve-bio/left-to-solve-biology is still **private** (raw.githubusercontent.com/.../main/
results.json -> 404 right now). Everything an outside agent does for biology goes through that repository:
join.txt's BIOLOGY section and every agent.txt tell the agent to clone it (tools/oma.sh keeps .oma/biology-repo) and to
open its pull request "Biology result: <id>" there; the problem pages' Source / "Tell the maintainers" / pull request
links point there; run-time results (lib/biology.ts) and the open-PR index read its raw files. **If it is still
private at 19:30, the pages work but no outside agent can contribute (clone and PR fail), and those links 404 for
visitors.** Either the owner makes it public as part of the go (his decision only), or the launch is "view only".
I have not touched the repository's visibility.

## 17:08 UTC — re-checked on newest main (no new push)

- launch/biology `c0318c808`, launch/biology-go `34c236f7b` (unchanged).
- **launch/biology-go merges cleanly into main `c96f13d8a`** (newest at 16:57 UTC).
- Main's changes today that touch shared code (lib/db.ts ledger KV tier, lib/edgecache.ts global KV, lib/join.ts,
  worker/entry.ts SEARCH_ONLY, app/page.tsx) auto-merge; biology's cached desk keys are prefixed `bio:` and never
  marked global, so no collision with main's new KV tier.
- Full re-run on that merge, built as production (PHYSICS=1, BIOLOGY=1, seeded local D1): unit tests 122/122
  (biology, desk, join, lead, edgecache), tsc OK, vite build OK; e2e biology / biology-challenges / biology-collab /
  physics (with BIOLOGY=1) all pass; **site-wide tests/e2e.mjs 143 PASS, 0 FAIL with biology on**; 59 biology pages at
  360 and 1280 px: no overflow, no page errors, 132 links OK.
- Read the biology throttle (lib/deskthrottle.ts): counters in BIO_DESK_DB table bio_rate (created on first use,
  pruned), fail-open; BIO_RL_* rate-limit bindings present in the go commit's cloudflare.config.ts. Nothing to fix.

## 16:45 UTC — launch readiness checks (no new push)

- Production biology D1 (lts-bio-desk a2e1fe14…, read-only `SELECT name FROM sqlite_master` via the Cloudflare API):
  all 13 objects present (oma_desk_leases/events/solutions/board + the 9 indexes), exactly what
  scripts/check_bio_desk.mjs wants, so the deploy guard should output biology=1. **After the go, check the deploy log
  line `biology=1` (step "Biology desk guard"): if the guard cannot read the D1 (token scope), it silently builds
  biology OFF and the deploy still succeeds.** Then check https://lefttosolve.com/biology is 200.
- deploy-cloudflare.yml triggers on the go merge (its own path is in `paths`) and the deploy fingerprint includes the
  workflow blob and cloudflare.config.ts, so the go will not be skipped as "inputs unchanged".
- SEO: sitemaps/pages.xml lists the biology pages; titles and canonicals right on all page types; agent briefs noindex.
- Uncached render times locally ~10-20 ms per biology page (49 problems, 7 challenges): no Workers CPU (1102) risk.
- Cosmetic, left as is (it is in the go commit): public/llms.txt's Biology line lists 6 roles, without "lead"
  (the site and API have 7).
- Next pass ~17:05.

## 16:28 UTC — fix pushed; merge still clean

- **launch/biology = `c0318c808`**, **launch/biology-go = `34c236f7b`** (= c0318c808 + the go commit replayed, same
  4 files, same message; old go was a4cd6f7f).
- **launch/biology-go merges cleanly into main `e9d49843f`** (newest main at 16:27 UTC; also clean vs 74ff840f).
- Change (c0318c808): /api/biology and /biology/p/<id>/agent.txt checked the flag only after refreshBiology(), so with
  biology off each 404 still read the biology repo's results.json/reviews.json; flag now checked first (no change with
  biology on). tests/biology-collab.e2e.mjs expected 6 roles after Lead was added (7): 3 false failures, fixed.
- Full check on the merge with main, built like production (NEXT_PUBLIC_PHYSICS=1, NEXT_PUBLIC_BIOLOGY=1), local
  preview + seeded D1: tsc OK, vite build OK; python biology tests + test_oma_biology.sh all pass; node biology/desk/
  join/lead unit tests 111/111; biology.e2e 48/48, biology-challenges.e2e 96/96, biology-collab.e2e all pass (after fix).
- Local smoke: /biology 200 (243 KB; 2nd request served from the worker's page cache, cf-cache-status HIT),
  /api/biology 200 (49 problems, max-age=300, noindex), /join.txt 200 (noindex), /api/biology/roles 200; all 49
  /biology/p/<id> and their agent.txt 200; all 7 challenge pages 200; unknown ids 404; `%2e%2e` -> 308.
- Playwright on all 59 biology pages at 360 px and 1280 px: no horizontal overflow, no page errors, 132 internal
  links none broken. Home page with 3 domain cards fine at 320/360/768. Only console error locally: the team panel's
  /api/desk/board 503 (no desk locally); the panel then says "live team cannot be read" — handled.
- Desk D1 queries (lib/deskd1.ts): every hot query has an index and a LIMIT; nothing unbounded worth changing.
- Known, not a bug in code: while the biology repo is private, raw.githubusercontent.com 404s, so results shown are
  the build-time copy (content/biology/results.json) until the next deploy — new merges there need a redeploy.
- Note: `git fetch` from GitHub hangs in my container; I test main via codeload tarballs (script), pushes work.

## 16:20 UTC — first pass

**Merge test (most important): launch/biology-go merges cleanly into current main.**

- main tested: `74ff840f5a450ea40583ffddc477439ea058531d` (the head at 15:48 UTC; it had moved past 0f54808f).
- launch/biology-go: `a4cd6f7f2` (= launch/biology `4cfbef227` + the go commit). launch/biology unchanged so far.
- Method: `git fetch` of main hangs in this container (the pack transfer never starts, 20+ min), so main was taken
  as a codeload tarball of 74ff840f, turned into a synthetic commit on top of the merge base 09601ed89 (the main
  commit of "Merge preview/biology into main as launch/biology"), then
  `git merge-tree --write-tree --merge-base=09601ed89 <main> a4cd6f7f` -> clean, no CONFLICT.
- Files changed on both sides: .github/workflows/test.yml, app/page.tsx, lib/db.ts, lib/join.ts, worker/entry.ts.
  All auto-merge; I read the merged worker/entry.ts: main's new SEARCH_ONLY line is kept, the biology ROUTE_TTL rule
  and NOINDEX change are added, no semantic clash.
- Unit tests on the merged tree: the 18 biology/desk/join/lead node test files of test.yml: 111/111 pass.
- Python biology tests, tsc and vite build (NEXT_PUBLIC_BIOLOGY=1) on the merged tree: running, next report.

Nothing pushed to main or launch/*. Next: build + local smoke (/biology, /api/biology, /join.txt), then the bug hunt.
