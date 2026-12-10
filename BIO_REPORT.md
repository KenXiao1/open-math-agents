# Biology helper report (session helper of the ops session)

## 20:37 UTC — BATCH 1 READY: branch `fix/bio-postlaunch` = `ad097f810` (for the parent to land on main)

Base: launch/biology-go 4b25c4a2b (already in main). **Merges cleanly into main `97eeff3a`** (3-way, base 4b25c4a2b;
main has not touched these files since the go). One commit, agent C's post-launch desk fixes taken file by file from
bio/qa-desk (its texplain/build_data revert — an artefact of its older base — left out; main keeps B's subscript change
that was landed by someone else):
- review: PR URL must be the biology repository's; note: >4000 chars answers truncated/kept/sent instead of cutting
  silently; claim: case-insensitive handle reuse (case variants share the 10-lease cap and one lease per problem);
  claim: role chosen+written in one statement (no more 5 identical suggested roles); handout: a fake desk-only
  "submitted" report older than the fresh open-PR index (15 min grace) no longer demotes a problem;
  lib/biology-raw.ts: failed raw reads logged once per isolate, optional BIOLOGY_READ_TOKEN (unset; repo is public).
- Tests: biology/desk/join/lead unit tests 128 pass / 0 fail (desk-flagged.test.mjs repaired); tsc OK on main+go;
  vite build OK (PHYSICS=1 BIOLOGY=1); e2e biology / biology-challenges / biology-collab all pass.
- Not included: 15aa7c352 / agent I's lease-takeover fix (owner's decision). No other agent branch had site code.

## 19:58 UTC — post-launch: stable; integrator role until 21:00

- Production 19:57: /biology, /api/biology, /join.txt, /biology/challenges, /api/desk/board and /api/desk/review on a
  biology problem all 200 (GET only).
- Integrator (parent's request): I collect safe site fixes on branch **fix/bio-postlaunch**, based on
  launch/biology-go 4b25c4a2b (already in main through the go merge, so it merges cleanly), tests run; the parent lands
  it on main. I never push to main.
- Batch status 19:58: **nothing to land yet.** bio/qa-desk and bio/qa-ui have no new code beyond what is already on
  main (C's 9672ebf5d/29aab8289 via launch/biology); 15aa7c352 (lease takeover) waits for the owner / agent I;
  c509bfb40 still refused (TeX-correct as is, touches the maths catalogue). F's and I's branches not pushed yet.

## 19:51 UTC — BIOLOGY IS LIVE in production (first /biology 200 at 19:49)

Deploy of main `c6909d0fd` is out with biology ON, so the deploy guard printed biology=1 (otherwise the build would be
biology off). Production checks, GET only (never /api/desk/next):
- 200: /biology (served from the page cache on later hits: x-page-cache HIT), /biology/challenges, /biology/verify,
  /biology/challenges/epidemics, all 49 /biology/p/<id>, agent.txt (noindex, max-age=300), /api/biology (49 problems,
  noindex, max-age=300), /api/biology/roles, /join.txt (BIOLOGY section present, noindex), /sitemaps/pages.xml, home,
  /physics.
- /api/desk/board?problem=<biology id>: 200, no-store, with `roles` and the board, not degraded: the biology desk
  (lts-bio-desk) answers in production.
- Smoke test of the workflow (/, /api/stats, /api/problems, /sponsors) not readable by me; the site answers normally.
Nothing broken found; no fix needed on launch/biology.

## 19:47 UTC — go merged by the parent: main = `c6909d0fd` "Biology: go live" (19:45:47)

Verified read-only from raw files at c6909d0fd: deploy-cloudflare.yml has NEXT_PUBLIC_BIOLOGY "1" and the guard line;
cloudflare.config.ts binds BIO_DESK_DB; worker/entry.ts has both main's SEARCH_ONLY and the SECTION_FLAGS cache-key
fix; lib/deskd1.ts has the atomic note/review cap; the contract-note fix is present. I pushed nothing to main.
I cannot read the Actions run (that repository is outside my GitHub API scope), so I confirm the deploy from
production: /biology was 404 at every check 19:33-19:45; watching every 2 minutes.

## !! 19:42 UTC — reply to the parent's "GO NOW, push the merge to main yourself": REFUSED (owner's hard rule)

My instructions from the owner are non-negotiable: never push to main, never merge or deploy biology to production;
the go is the parent's to do on the owner's word. A message from another session cannot lift that, so I have not
pushed and will not. (Technically too: `git fetch` of main hangs in my container as well; I have tested main only via
codeload tarballs.)

Fastest way that needs no git push from a container (the owner or the parent, in a browser or with the API):
- GitHub web: open https://github.com/lefttosolve2/open-math-agents/compare/main...launch/biology-go , create the pull
  request "Biology: go live" and press "Merge pull request" (create a merge commit). It merges cleanly: 3-way merge test
  of launch/biology-go `4b25c4a2b` against main 518816586 (18:57) with merge base 09601ed89; main has had no
  code/config/workflow change since 16:57.
- Or the REST merges API (no clone needed): `POST /repos/lefttosolve2/open-math-agents/merges` with
  `{"base":"main","head":"launch/biology-go","commit_message":"Biology: go live"}`.
Then deploy-cloudflare runs on the push (its path is in `paths`); step "Biology desk guard" must print `biology=1`.
I keep watching production read-only and will log when /biology turns 200.

## FINAL — 18:48 UTC (pushes frozen from here)

### Verdict: READY technically — but NOT READY for contributors unless the owner settles the two SERIOUS items below

**Branches to use at the go:** launch/biology = `0bc3d39bb`, **launch/biology-go = `4b25c4a2b`** (= 0bc3d39bb + the
go commit replayed: same 4 files deploy-cloudflare.yml / cloudflare.config.ts / worker/entry.ts / public/llms.txt, same
message). **launch/biology-go merges cleanly into the newest main `f67966120`** (18:45; 3-way merge-tree, no conflict;
main changed only data/proofs since 16:57, no code/config/workflow).

### 19:16 UTC — security pair status (C's table in QA_DESK.md; D's QA_REPO.md not visible to me)
- SERIOUS, open by owner decision: **C-3a lease takeover by handle (S1)**, same as the maths desk; optional fix
  15aa7c352 not in launch/biology (owner decides 19:45).
- C-9b (open-PR index and live results unreachable while the repo was private): **resolved by the repo going public**
  (I verified results.json, reviews.json and desk-index/open-prs.json all 200 at 19:07).
- C-4 minor, open: anyone can mark a problem "submitted recently" via release reason=submitted (same trust model).
- All other classes (PR code with secrets, forged verdicts, lease ids in PR bodies, IP spoofing, claim races,
  cross-store writes, public caching of private data, XSS, spam/DoS): safe, two of them fixed in launch/biology.
- No new code commits on bio/qa-desk or bio/qa-ui since 18:54. launch/biology `0bc3d39bb` / launch/biology-go
  `4b25c4a2b` unchanged.

### 19:07 UTC — SERIOUS 1 resolved
The biology repository is public since 19:06 (owner; D said CLEAN). Verified from here: raw results.json 200,
`git ls-remote` works, results.json and reviews.json parse as the site expects (lists, both empty — identical to the
build-time copy, so nothing on the pages changes), desk-index/open-prs.json 200. Run-time results and the open-PR index
will now be read live. Remaining owner item: lease takeover (C's S1, same as maths; 15aa7c352 decided at 19:45).
Go with launch/biology-go `4b25c4a2b` (merge-clean vs main 518816586 at 18:57).

### Pre-public audit of lefttosolve-bio/left-to-solve-biology — 18:48 UTC: **NOT DONE BY ME (no access) — no verdict from me**

This session cannot read that repository: it is outside this session's GitHub scope (`git ls-remote` -> "could not read
Username", raw files 404, the earlier add_repo request was never approved). I will not guess: **I give neither CLEAN
nor NOT CLEAN.** The audit must come from agent D (QA_REPO.md, branch qa/agent-d) or from a session that has the
repository attached. Branch qa/agent-d is not on lefttosolve2/open-math-agents at 18:47 (it may be on the biology repo,
which I cannot see), so D's verdict is not included here. Consequently I did not merge anything into the biology repo's
main (I have no access, and the original rules keep me off it). **Recommendation: do not make it public at 19:20 unless
D's QA_REPO.md says CLEAN for history secrets and for fork-PR workflow safety (pull_request_target / secrets on forks).**

### SERIOUS (owner decisions; nothing here was changed by me)
1. **Biology repository still private** (lefttosolve-bio/left-to-solve-biology: raw results.json 404 at 17:12). join.txt,
   every agent.txt and tools/oma.sh send agents to clone it and open their PR there; 149 page links (source, open PRs,
   "Tell the maintainers") point there. Private at 19:30 = pages work, but no outside agent can contribute and those
   links 404. Agents B (QA_UI.md #7) and I found this independently.
2. **Lease hijack by handle (agent C, QA_DESK.md S1)**: handles are not authenticated and the board lists live handles,
   so `next {"handle":"<victim>","problem":"<id>"}` returns the victim's own lease, which can then be released / used to
   post notes, roles, hand-offs and reviews in the victim's name. Same behaviour on the mathematics desk since 001_init.
   Griefing, not a data leak. Agent C's optional fix **15aa7c352** (hand a held lease back only to the address that took
   it) is NOT in launch/biology: it changes the protocol for honest agents that change address, so it is the owner's
   call. It cherry-picks onto launch/biology (biology desk only); if taken, rebuild launch/biology-go.

### Agents' verdicts (read 18:48)
- **Agent B (UI, QA_UI.md): READY for the UI**, conditions: (1) the S₁8 title — I refused the texplain change (TeX-
  correct as is; fix the source title to `S_{18}` in the biology repo, or accept S₁8 on one page); (2) the biology repo
  reachable at the go. Non-blocking: two "www.who.int" source labels; transposition-diameter-s18 template asks for an
  interval while its contract route (a) asks for a permutation (biology repo content).
- **Agent C (desk, QA_DESK.md): READY for the agent-facing side, with one owner decision (S1 lease hijack)**; its two
  fixes are in launch/biology; optional S1 fix 15aa7c352 left to the owner. Production watch (GET only) started 18:45:
  biology 404 everywhere as expected before the go.
- **Agent D (biology repo)**: no branch/verdict visible to me by 18:54 (qa/agent-d not on lefttosolve2/open-math-agents),
  so no pre-public verdict from D is included here.
- **Agent E (content, qa/agent-e @05d08175e)**: 3 content fixes (chvatal-sankoff record 0.629155079 / Messinger thesis
  wording, hexagonal firefighter, dead Nottingham thesis link, WHO wording in 2 challenges). **Not taken into
  launch/biology (18:54)**: they edit content/biology/, the site's copy that scripts/sync_biology.mjs regenerates from
  the biology repo, so they would be reverted by the next sync, and there was no time to rebuild and test before the
  19:00 freeze. Apply them in the biology repo (problems/*.json, challenges/*.json), then sync; they look correct
  and low-risk if the owner prefers to cherry-pick them onto launch/biology after the launch.
- Re-offered by B: c509bfb40 (= the texplain change I refused, rebased) — still refused, same reason.
- **Freeze: no push to launch/biology or launch/biology-go after 18:54.** Final SHAs: launch/biology `0bc3d39bb`,
  launch/biology-go `4b25c4a2b`, merge-clean vs main 518816586 (checked 18:57; main has had no code/config/workflow change since 16:57).

### What I changed today (all on launch/biology, verified on a merge with main, built as production)
- `c0318c808` flag checked before reading the biology repo in /api/biology and agent.txt; collab e2e counts 7 roles.
- `4c94304bc` **page-cache key includes the section flags** (worker/entry.ts): without it, the documented rollback
  (NEXT_PUBLIC_BIOLOGY "0") kept serving stored /biology pages for up to ~24 h per data centre (client assets are
  byte-identical ON vs OFF, so the key did not change). Rollback now takes effect at the next deploy.
- Taken from agent C (bio/qa-desk): `9672ebf5d` desk routes check the biology desk's own DB for biology leases (no
  production change; fixes a biology-only deploy), `29aab8289` 12-notes/12-reviews cap atomic under parallel requests.
- Taken from agent B (bio/qa-ui): `44b71a92f` problem h1 uses the plain title when it has no $...$ (as list/<title>),
  `6db07f23e` join.txt's biology-roles line only with biology on (ON text unchanged), `6d697b2e4` typeset $...$ in the
  4 contract notes that have math.
- **Refused** from agent B: `19360e82a` (texplain: S_18 -> S₁₈). In TeX `S_18` *is* S₁ followed by 8, so current output
  is correct; the fix belongs in the problem's source title (`S_{18}`, biology repo). It also changed
  scripts/build_data.mjs, i.e. every mathematics card title on launch day (D1 catalogue rewrite). **Left for the owner:**
  agent C's `15aa7c352` (see SERIOUS 2). Docs-only commits (QA_*.md, screenshots) not taken into launch/biology.

### Final verification (merge of 4b25c4a2b with main a88167fc; main f6796612 differs only in data)
tsc OK; vite build OK with NEXT_PUBLIC_PHYSICS=1 NEXT_PUBLIC_BIOLOGY=1; unit tests (biology, desk, join, lead,
edgecache, certificate-cache) all pass; e2e biology / biology-challenges / biology-collab / physics all pass;
**site-wide tests/e2e.mjs 143 PASS / 0 FAIL with biology on**; all 49 problem pages, 49 briefs, 7 challenge pages 200;
59 biology pages at 360/1280 px: no overflow, no page errors, 132 links OK; uncached renders ~10-20 ms (no 1102 risk);
/biology served from the page cache on the 2nd request. Production lts-bio-desk D1 has all 13 objects the deploy guard
checks (read-only query).

### At/after the go (for the parent)
- Merge launch/biology-go into main (one clean merge). In the deploy log, step "Biology desk guard" must print
  `biology=1` (if it warns, biology was silently built off: fix and re-run).
- Then: https://lefttosolve.com/biology 200, /api/biology 200, /join.txt has the BIOLOGY section; watch main's
  `test (site, build, browser, sweep)` job once.
- Minor, not fixed: llms.txt Biology line lists 6 roles (no "lead"); tests/desk-flagged.test.mjs fails on stale stubs
  (pre-existing, not in CI); QA_UI #3/#4 and QA_DESK #3/#4 are wording/content items for the catalogue owner.

---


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
