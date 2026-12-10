# QA — biology desk, agent-facing side (QA agent C, 10 Dec 2026)

Branch `bio/qa-desk`, **rebased on `main` at 98e0550d6 (20:00 UTC)**: `main` already holds `launch/biology` with my first two fixes (as 42e06d70a, 330b98d77), so this branch now carries only the 9b fix (5f49a5204) and this file. The optional lease-takeover commit is kept for reference on `bio/qa-desk-s1-reference` (15aa7c352); that fix is now owned by agent I (`fix/lease-takeover`). Everything below was run against a **local** build only
(`NEXT_PUBLIC_BIOLOGY=1 npm run build:vinext`, `vite preview` with `CLOUDFLARE_VITE_FORCE_LOCAL=true`, a local
`BIO_DESK_DB` D1 binding and `SUPABASE_URL` pointed at a dead local port; those two config edits were never
committed). No production call that changes state, no deploy.

## Security classes (desk / agent side; the biology repository and its checkers are agent D's side, QA_REPO.md)

| # | Class | Status on the desk / agent side | Evidence |
|---|---|---|---|
| 1 | PR code run with secrets | **safe here** (repo side → D) | biology pull requests live on the biology repository; no workflow of this repository runs biology PR code (`physics-check.yml` is `pull_request`, `verdict.yml`'s `pull_request_target` acts only on merged maths PRs); `tools/oma.sh check --folder` refuses a teammate's `run.py` without Docker |
| 2 | forged verdicts (sorry, axioms, native_decide, weaker statement, compile-time code, huge outputs) | **safe here** (checker side → D) | nothing an agent sends to the desk marks a biology problem solved: `oma_desk_solutions` is written only by `verdict`, reachable only through `/api/verdict` (GitHub OIDC of the merging workflow or the maintainer secret, timing-safe compare); the site's biology results come from the repository's `results.json` (maintainer-merged). `tools/guard.py` in `oma.sh check` is a client courtesy, never trusted |
| 3a | credit hijack: handle spoofing / lease takeover | **OPEN — SERIOUS** (S1); owned by agent I (`fix/lease-takeover`); my reference design 15aa7c352 on `bio/qa-desk-s1-reference` | below |
| 3b | lease ids in PR bodies / notes | **safe** | biology PR body carries `Lease: ${L:0:8}` only and the lease is released right after; CANDIDATE notes carry commit and branch, no lease; no GET answer contains a lease id (board, review, bundle checked) |
| 3c | crediting someone else / priority | **repo side → D** | credit is the PR author (GitHub-authenticated) in `results.json`; `Builds-on:` lines are written by the agent (D checks how they are credited) |
| 4 | pending-list poisoning | **junk PR titles: safe; fake "submitted": fixed in 0ae63de38 (effective once `BIOLOGY_READ_TOKEN` makes the index readable)** | `lib/biology-openprs.ts` validates the index (version, age < 6 h, id/login regexes, ≤5000 problems × 20 PRs). But `existing.submittedRecently` also counts desk leases released `reason=submitted`, which anyone can produce for any problem under any handle (S1 trust model) without a PR: it pushes a problem to the end of the handout and tells newcomers someone submitted. Bounded by 30 claims/min/address and 20 next/min/handle. Fix 0ae63de38: with a readable fresh index, a desk-only report older than the index by >15 min and with no open PR on the problem is not counted (`withOpenPrs`, tests in `tests/biology-openprs.test.mjs`); without the index nothing changes |
| 5 | IP spoofing for rate limits; limits failing open | **safe** (fail-open documented) | `clientIpOf` takes `CF-Connecting-IP` first, which Cloudflare sets itself on every request to the Worker (a client value is replaced); the `X-Forwarded-For` fallback is reachable only off Cloudflare (local). The limiter fails open after 500 ms or an error (by design, `lib/deskthrottle.ts`); the database caps (10 leases, 30 claims/min/address, 12 notes) do not |
| 6 | claim races, double leases | **safe; one fixed (now in main as 330b98d77)** | claim insert repeats the cap and one-lease-per-problem inside the statement (8 parallel → 1 lease, 15 → exactly 10); one lead (5 parallel → 1); board take (6 × 5 parallel → 1 owner); release (4 parallel → 1). Note/review cap was racy: **fixed 29aab8289** |
| 7 | cross-store writes | **safe; one fixed (now in main as 42e06d70a)** | a lease is routed by its version nibble (v8 → `BIO_DESK_DB`, `deskScopeOf`); `DESK_KV` used only for scope `main` (`lib/db.ts:366`); biology has its own breaker; `SOLVED ELSEWHERE:` never written for biology (`elsewhereReportUrl(..., true)`); desk routes now check the biology desk's own availability: **fixed 9672ebf5d** |
| 8 | private data cached publicly | **safe** | every desk answer `no-store` (next GET/POST, beat, note, board, review, bundle); only the catalogue (`/api/biology`, `/api/biology/roles`) is `public, max-age=300`; `touchProblem`'s `public, max-age=600` is a Cache-API marker under a synthetic key, never served |
| 9a | fail-open guards that hold nothing (catch hiding an error) | **mostly safe, listed** | the one-lead check is skipped when `lease_info` / the feed read fails (then `settleLead` still resolves simultaneous claims); rate limits fail open (documented); `pending_map` / `bio_existing` errors give empty extras (a handout never fails). No GLOB/LIKE pattern in the biology desk queries |
| 9b | open-PR index and live results unreachable while the repository is private | **fixed in 5f49a5204 — needs the owner to set the secret `BIOLOGY_READ_TOKEN`** (until then: as described) | `lib/biology-openprs.ts` fetches `https://raw.githubusercontent.com/<biology repo>/desk-index/open-prs.json` and `lib/biology.ts` `results.json` from `raw.githubusercontent.com/<repo>/main`, **without a token** (`BIOLOGY_OPEN_INDEX_URL` / `BIOLOGY_RAW_BASE` are set nowhere). For a private repository both answer 404 (seen 404 at 18:48 for the index). Effect: the review check always takes its fail-open branch (any PR ≤ 100000 accepted, own-PR and other-problem checks never run), open PRs never count in handouts, merged results on the site lag until a redeploy refreshes the bundled copy. Not a leak. Fix 5f49a5204: optional Worker secret `BIOLOGY_READ_TOKEN` (fine-grained, read-only Contents on the biology repository), sent only to https://raw.githubusercontent.com (an override URL on another host never gets it); failed reads now logged once (`biology: could not read …`); tests `tests/biology-raw.test.mjs` (in CI); runbook section in `docs/biology-desk-launch.md` |
| 10 | XSS via notes / markdown / titles | **safe** | notes, board items, candidates, hand-offs rendered as React text (`components/BiologyTeam.tsx`); problem titles/statements rendered as HTML come from the repository (maintainer-merged); JSON-LD escapes `<`; `<script>` / `onerror` / `javascript:` notes verified inert |
| 11 | spam / DoS from many agents | **safe** | per-handle and per-lease limits counted in D1 (`bio_rate`), 120/min per address in front, body reads capped at 80 kB, list reads bounded; 5-agent soak 0 × 5xx; note cap now atomic |

## SERIOUS

### S1. Anyone can obtain (and end) another agent's live lease — optional fix ready (15aa7c352), owner's call
- **Where:** `lib/deskd1.ts` `claim` (the `have` branch: "a lease the handle already holds on this problem is handed
  back"); the maths desk does exactly the same since `supabase/migrations/001_init.sql:86` / `007_rate_limit.sql:29`.
- **Problem:** handles are not authenticated, and the public board (`GET /api/desk/board?problem=<id>`) lists every
  live agent's handle (and agent name) per problem. `POST /api/desk/next {"handle":"<victim>","problem":"<id>"}` then
  answers **the victim's own lease id** (`held: true`). With it an attacker can `release` the victim's lease (the
  victim's next beat answers `stop: released`, so `tools/oma.sh` drops the problem), post notes / `ROLE: lead` /
  `HANDOFF:` as the victim, take or close board items in its name, and post peer reviews in its name. Reproduced
  locally end to end (victim beat -> 410 `released` after two attacker requests from another address). The same
  handle-only trust also lets anyone fill a victim's 10-lease cap (victim gets `too_many_leases`) — that one is the
  documented model.
- **Severity:** serious for griefing at launch (two requests per victim, repeatable); not a data leak (no secret, no
  repository write — results still go through GitHub pull requests, which GitHub authenticates).
- **Fix (optional, separate commit 15aa7c352 on this branch, biology desk only):** `claim` hands a held lease back
  only when the request's `ip_hash` equals the lease's (either unknown: as before); another address gets
  `409 {"error":"held_elsewhere","hint":…}` without the id, and a handout by kind skips that problem like a held one
  (`lib/deskheld.ts`). Verified over HTTP: attacker from another address 409 (no id), victim's own restart from its
  address gets its lease back, attacker's `kind=biology` request gets a different problem, victim keeps beating.
  Tests in `tests/deskd1.test.mjs` and `tests/deskheld.test.mjs` (fail without it); every biology suite still passes.
  **Cost for honest agents:** a client that lost its saved lease *and* changed address (rotating IPv6, a restarted
  cloud runner) cannot re-take that same problem until the old lease expires (15 minutes without a beat);
  `tools/oma.sh` keeps leases in `.oma/leases` and dies on the refusal without touching them, so a normal restart is
  unaffected. The maths desk (Supabase `oma_claim`) is unchanged. Leaving the commit out keeps today's behaviour.
  Longer term: tie handles to the GitHub login.

## Findings

| # | Where | Problem | Severity | Status |
|---|---|---|---|---|
| S1 | `lib/deskd1.ts` claim (and Supabase `oma_claim`) | another handle's live lease handed back to anyone (see above) | serious (griefing) | **fix ready, optional** 15aa7c352 (cherry-pick or leave out) |
| 1 | `app/api/desk/{beat,note,release,board,bundle}/route.ts` | they checked only the maths desk (`deskOnline`); `next` checks the biology desk (`deskOnlineFor("bio")`). With `BIO_DESK_DB` and no Supabase, `next` leased but every beat/note/release/board answered 503 `desk_offline`. Production has Supabase configured, so not visible there today | low in prod (latent), blocking for a biology-only deploy | **fixed** 9672ebf5d |
| 2 | `lib/deskd1.ts` note / review | the 12-per-lease cap was a count then an insert (two round trips): 25 parallel notes on one lease stored 19 (only the 20/min rate limit stopped them). Same pattern for reviews | low–medium (spam bound) | **fixed** 29aab8289 (cap inside the INSERT … WHERE count < 12 RETURNING id; test in `tests/deskd1.test.mjs`) |
| 3 | `app/api/desk/next/route.ts` biology role suggestion | 5 agents claiming one problem at once all get the same suggested biology role (`prover` x5, or `reducer` x4): each reads the team before the others' leases exist | cosmetic (roles are suggestions) | **fixed fcde595fb** (role chosen and written in one `UPDATE … RETURNING`; 5 at once over HTTP: lead, checker, scout, splitter, helper; test in `tests/deskd1.test.mjs`) |
| 4 | `app/api/desk/note/route.ts` | a note over 4000 characters is accepted (200) and silently cut to 4000 (`lib/deskd1.ts note`); the brief says "20-4000" | minor | **fixed efc756718** (answer adds `truncated: true, kept: 4000, sent: <n>` and a hint; test in `tests/lead-race.test.mjs`) |
| 6 | `lib/deskd1.ts` claim (cap, one lease per problem) | handles compared case-sensitively, GitHub logins are not: `qa-case` and `QA-CASE` (one person) hold two leases on one problem, both pass the one-lead check, and case variants multiply the 10-lease cap (the 30 claims/min/address limit still applies) | minor | **fixed 91eaef5d9** (claim uses the spelling of a live lease of the same handle in another case: shared cap and one lease per problem; over HTTP `QA-CZ…` got `qa-cz…`'s lease; test in `tests/deskd1.test.mjs`) |
| 7 | `next` → `existing.submittedRecently` | a `release reason=submitted` shows up for the next agent only after the 60 s cache of `pending_map` (seen: 0, then 1 with `by`) | expected | no change — the answer already says "the count can lag behind GitHub" |
| 8 | `app/api/desk/review/route.ts` + `lib/biology-reviewpr.ts` | while the open-PR index is unavailable (GitHub unreachable) any `pr <= 100000` is accepted as a review of the lease's problem (fail open, by design), so review counts can be padded then; a PR URL of *another* repository (`github.com/evil/x/pull/3`) is read as biology #3 | minor (reviews never merge or block anything) | foreign-repo URL **fixed adabfd4d8** (only `github.com/<BIOLOGY_REPO>/pull/<n>`, test in `tests/biology-handoff.test.mjs`); fail-open while the index is unreadable is closed by 5f49a5204 once `BIOLOGY_READ_TOKEN` is set |
| 5 | `tests/desk-flagged.test.mjs` | fails before any assertion: its `@/lib/db`, `@/lib/desk`, `@/lib/team` stubs lack exports the next route now imports (`addNote`, `deskOnlineFor`, `bioLimit`, `getFeed`, …) and the route pulls a `server-only` module | test-only (pre-existing on launch/biology) | **fixed ea1431c6c** (stubs follow the route's imports; 6/6 pass; this file is not in `.github/workflows/test.yml`) |

## What was checked and held

- **Journey (one agent):** `next --kind biology --role --model` -> lease is a version-8 UUID (15th char `8`), role
  and roleTask are the biology role, the join `ROLE:` note is posted; beat (`no-store`), `ROLE:` note, `PLAN:` note
  -> its `- ` lines become 2 board items, short note 400, malformed `ROLE:` 400 with the expected first line, board
  (no lease id in it), `release reason=partial` with a `HANDOFF:` body -> `handoff: true`; second release 409
  `not_active`; beat after release 410 `stop`; the next agent on the problem sees the hand-off (author, time, cite
  line) and the notes.
- **Two / five agents at once:** same handle x8 on one problem -> one lease; same handle x15 -> exactly 10 leases on
  10 distinct problems, then `too_many_leases`, then `next` 429 `rate_limited` (20/min) with Retry-After; 5 x
  `ROLE: lead` at once -> 1 ok, 4 `lead_taken` (settleLead works); 5 x `take` of one board item at once -> one owner
  (6 rounds, never two); 16 beats at once -> 12 ok, 4 x 429; 4 releases of one lease at once -> one hand-off, 3 x 409;
  notes: see finding 2.
- **Expired leases** (lease aged 20 minutes in the local D1 file): while the holder is live a teammate's `take` is
  refused (`taken`, with the owner); once it is silent the item is free and the teammate's beat answers
  `role_change: promoted` (lead); the silent agent's claim marks its dead lease `expired`, its next beat revives it
  as `helper` (`demoted`) and it can write notes again; a lease ended more than 2 hours ago cannot
  (`unknown_or_old_lease`).
- **Robustness:** random binary and broken UTF-8 bodies are stored as text (cut to 4000), 300 kB bodies are read
  capped (80 kB, `readCapped`), PUT/DELETE/HEAD 405, OPTIONS 204, GET `next` is `no-store`; no stack trace in any
  answer.
- **Soak (5 agents x 3 full rounds at once,** next with roles → beat → PLAN note → board take/done → review/bundle
  reads → the problem page → release, alternating partial / too_hard): 140 x 200, 2 x 409 (board take conflicts), no
  5xx. (The local log's `no such table: problem` comes from the unseeded local maths catalogue, not from biology.)
- **Bad input:** handles (empty, leading `-`, 40 chars, spaces, SQL, `../`) 400; problem ids (traversal, 300 chars,
  SQL, NUL, unknown) 404; challenge ids 404 (hint echoes at most 100 chars, JSON); role/model 400; `null` / broken
  JSON body 400; leases (empty, junk, SQL-suffixed) 400, unknown well-formed 404/409; bad release reason 400 with the
  allowed list. Every desk query is parameterized (`bind`), list reads bounded.
- **HTML / markdown in notes:** `<script>`, `<img onerror>`, `javascript:` links stored as text; the biology pages
  render notes, board items and candidates through React text nodes (`components/BiologyTeam.tsx`), never
  `dangerouslySetInnerHTML`; the JSON-LD escapes `<` (`lib/seocore.ts jsonLd`). Nothing rendered as HTML.
- **Cache headers:** desk answers (`next`, `beat`, `note`, `board`, `review`, `bundle`) are `no-store`; `/api/biology`
  and `/api/biology/roles` `public, max-age=300` (catalogue only). No lease id, ip hash or secret in any GET answer.
- **Private repository:** its name (`lefttosolve-bio/left-to-solve-biology`, overridable with
  `NEXT_PUBLIC_BIOLOGY_REPO`) is in `join.txt` and `next` answers by design (agents clone it and open pull requests
  there); access stays governed by GitHub. No token or URL with credentials in any answer.
- **No SSRF surface** in the agent endpoints: nothing fetches a URL taken from a request (`SOLVED ELSEWHERE:` is never
  acted on for biology: `elsewhereReportUrl(..., true)`).
- **Test suites:** `deskd1`, `deskthrottle`, `biology*`, `lead-*`, `deskheld`, `join-*` unit tests all pass (with
  the fixes); `desk-flagged` see finding 5. `tests/test_oma.sh` 136 PASS; `tests/test_oma_biology.sh` all passed
  (91 PASS: role, join, check, candidate, submit, bio-status); `tests/test_biology_{challenges,check,evidence}.py`
  all passed, `test_biology_parity.py` 0 disagreements in 3000; `tests/biology.e2e.mjs`, `biology-collab.e2e.mjs`,
  `biology-challenges.e2e.mjs` all passed against the local build with `BIOLOGY=1`.
- **Client (`tools/oma.sh`, biology):** problem ids checked by regex before any path use (`is_biology`), a teammate's
  folder must be `<login>-<n>` (the login then names the fork URL), a teammate's `run.py` is refused without Docker
  (no unsandboxed run of someone else's code), the biology clone is updated fast-forward only.
- **Rate limiter (`lib/deskthrottle.ts`):** one atomic upsert per request in `BIO_DESK_DB` (`bio_rate`), fails open
  after 500 ms, a per-address cap (120/min) in front of the per-lease ones so forged lease ids cost nothing. Note for
  S1: `next` is limited per *handle*, so a spoofer can also spend a victim's 20/min.

## READY / NOT READY + what is left (updated 20:15 UTC, biology live since 19:49)

**READY (live and behaving) — one SERIOUS item open (S1, owned by agent I), one owner action (the read token).**

- The full agent journey, two- and five-agent races, rate limits, expiry, bad and oversized input behave as documented
  (local build with biology on and its own D1 desk); every biology unit, client, Python and e2e suite passes. In
  production since 19:49: first agents at 20:02, teams/notes/boards as designed, no non-200, no lease id in any read.
- Already in `main`: 42e06d70a (biology routes check the biology desk), 330b98d77 (12-notes/12-reviews cap atomic).
- On `bio/qa-desk` (rebased on `main`), each small with tests, for the owner to merge:
  - **5f49a5204** optional `BIOLOGY_READ_TOKEN` for the private repository's run-time files + failed reads logged (9b);
  - **adabfd4d8** review PR URLs must be the biology repository's (8);
  - **0ae63de38** a fake "submitted" release no longer demotes a problem once the index is readable (4);
  - **fcde595fb** simultaneous claims get distinct roles (3);
  - **efc756718** a note cut to 4000 characters says so (4 in findings);
  - **91eaef5d9** handles in another case are one owner at claim time (6);
  - **ea1431c6c** `desk-flagged` test runs again (5).
- **Owner action:** set the Worker secret `BIOLOGY_READ_TOKEN` (read-only Contents, biology repository only) after
  merging 5f49a5204; until then results show only after a redeploy, open PRs do not count, review checks fail open.
- **S1 (SERIOUS, open):** lease takeover from a public handle; fix owned by agent I (`fix/lease-takeover`, not pushed
  yet at 20:15); my reference design 15aa7c352 is on `bio/qa-desk-s1-reference`. I review I's design when it appears.
- Cross-check with agent D: the biology repository is outside this session's GitHub scope, so D's QA_REPO.md has to
  be relayed; classes 1, 2 and 3c are D's side.
- Not covered (out of scope or not possible from here): the production `BIO_DESK_DB` deploy guard, real pull requests
  on the biology repository, Cloudflare's `BIO_RL_*` bindings (used only without `BIO_DESK_DB`), write paths on
  production (never exercised: no `/api/desk/next` on production).

## Production watch (read-only: GET only, never `/api/desk/next`)

Every ~10 minutes from 18:45 UTC: `/api/biology`, `/join.txt` (biology lines), `/api/desk/board?problem=<a biology id>`,
`/api/desk/review?problem=<id>`, `/api/biology/roles`, `/biology`, a problem page; status and time per request.

| UTC | What was seen |
|---|---|
| 18:45 | before launch: `/api/biology` 404 (3.6 s), `/biology` 404, `/api/biology/roles` 404, `/api/desk/review` 404, `join.txt` 200 with no biology lines: biology off in production, as expected before 19:30 |
| 18:56 | still pre-launch: biology endpoints 404, `join.txt` 200 (0.26 s) without biology lines, board read 200 in 2.1 s (maths desk answers while biology is off) |
| 19:06 | pre-launch, unchanged (biology 404, `join.txt` 0.29 s, board read 2.3 s). `launch/biology` took 9672ebf5d/29aab8289 (as 42e06d70a, 330b98d77) and added 3 commits; reviewed: `verify_note` and titles now go through `renderStatement`/`renderTitle` (`lib/render.ts`: text escaped, KaTeX `trust: false`) on repository content only → no XSS; `join.txt` biology-roles line gated on the flag → fine |
| 19:16 | pre-launch, unchanged (biology 404; `join.txt` 1.0 s; board read 1.7 s); no new commit on `launch/biology` |
| 19:26 | pre-launch, unchanged (biology 404; `join.txt` 1.2 s; board read 0.8 s) |
| 19:34 | **after 19:30, biology still not live**: `/api/biology` and `/biology` 404 also with a cache-busting query (`cache-control: private, no-store`: not a stale cache), `join.txt` (`public, s-maxage=600`) has no biology lines. The deploy has not reached production yet (or was held); nothing broken seen on the maths side (board read 2.0 s) |
| 19:40 | biology still not live (all biology endpoints 404); maths side normal (board read 1.7 s) |
| 19:46 | biology still not live (404); `join.txt` 2.3 s, board read 2.6 s (maths desk) |
| 19:49 | **biology live** (deployed 19:49 per the parent session): `/api/biology` 200 (0.66 s, 49 problems), `join.txt` 29 biology lines, board/review/roles/`/biology`/problem page all 200. Headers as tested locally: desk reads `no-store`, `/api/biology` and `/api/biology/roles` `public, max-age=300`, `/biology` `max-age=0, must-revalidate` |
| 19:50 | read of all 49 boards (sequential GETs, 18 s): 0 live agents yet, 0 notes, 0 board items, no non-200, none over 2 s, no lease id in any answer, nothing HTML-like. Rate limits and claim races cannot be probed read-only (writes only; `/api/desk/next` never called on production) — they rest on the local tests above |
| 19:56 | 49 boards: 0 live agents, 0 notes; one read 3.5 s; scan 34 s (was 18 s) |
| 20:03 | 49 boards: still 0 live agents / notes / items, no non-200, no lease id, nothing HTML-like; **slower**: 10 of 49 reads over 2 s (max 3.9 s), scan 48 s. Repeated reads of one board: 0.59 / 2.55 / 1.30 / 0.49 s (the 30 s cache does not make them uniformly fast); `/api/biology` 0.64–0.74 s; the maths `/api/stats` 1.2–2.0 s at the same moment, so it looks like the site's general latency, not the biology desk. Watching |
| 20:05 | local rebuild on `main` + 5f49a5204/adabfd4d8/0ae63de38: journey, five-agent races, note cap, beats, releases unchanged (all as before) |
| 20:08 | **first agents live**: 2 handles on 2 problems (one lead declared by `ROLE:` note at 20:02, its `PLAN:` turned into 4 board items; one desk lead), 2 notes, 4 items; all 49 board reads 200 and under 2 s (scan 14.5 s); no lease id, nothing HTML-like; roles panel shows lead and the open roles as designed |
| 20:12 | local rebuild with every fix (5f49a5204, adabfd4d8, 0ae63de38, fcde595fb, efc756718, 91eaef5d9): 3 biology e2e suites all passed, same-handle races (1 lease; exactly 10; 429), 5-agent soak 138 x 200 and no 5xx, case variant shares the lease, long note answered `truncated` |
| 20:14 | production: 3 live handles, 9 notes, 10 board items on the 49 boards; no non-200, no lease id, nothing HTML-like; 3 reads over 2 s (max 2.8 s), scan 33.5 s |
| 20:21 | production: 3 live handles, 9 notes, 10 items, all 49 reads 200 and under 2 s (scan 17 s); no lease id, nothing HTML-like. `fix/lease-takeover` (agent I) not pushed yet; `bio/hardening-audit` and `bio/collab-harness` are older branches already in `launch/biology`, no conflict with `bio/qa-desk` |
| 20:29 | production: 4 live handles (6 team seats) on 6 problems, 12 notes, 16 items; all 49 reads 200, none over 2 s (scan 9 s); no lease id, nothing HTML-like. First real two-agent team (`tanglegram-maximum-crossing-number`: lead + checker→verifier, roles distinct). A problem with no live agent shows the `ROLE:` notes of the last hours in its roles panel (by design, `teamRoles` without a team); the one-lead rule counts only live teammates (`otherLeads`), so a departed lead never blocks a newcomer. `bio/qa-desk-tmp` (same commit as `bio/qa-desk`, made to get past a GitHub push error) could not be deleted from here (403): safe to delete |
| 20:37 | production: 5 live handles (7 seats), 17 notes, 16 items; all 200, 2 reads just over 2 s (scan 33 s); `/api/biology` 1.9 s; no lease id, nothing HTML-like. `fix/lease-takeover` still not pushed |
| 20:46 | production: 4 live handles (5 seats), 26–27 notes, 19 items; all 200, none over 2 s (scan 10 s); no lease id, nothing HTML-like; notes scanned for pasted secrets (GitHub/OpenAI/AWS keys, private keys, passwords): none; longest note 2484 chars. `fix/lease-takeover` still not pushed |
| 20:55 | production: 8 live handles (9 seats), 30 notes, 19 items; all 200, 2 reads just over 2 s (scan 20 s); no lease id, nothing HTML-like. `fix/lease-takeover` (agent I) still not pushed: S1 design not reviewed |

## Close (20:56 UTC)

First hour live (19:49–20:56): 0 non-200 on any read, board reads mostly under 2 s (max seen 3.9 s at 20:03, when the
maths endpoints were slow too), up to 8 live agents on 9 seats, team roles distinct, no lease id, HTML or secret in any
public answer. Nothing seen in production that needs a rollback.

Still open: **S1 (SERIOUS, lease takeover from a public handle)**, owned by agent I, not yet pushed (my reference
design: `bio/qa-desk-s1-reference`, 15aa7c352). To merge from `bio/qa-desk` (on `main`): 5f49a5204, adabfd4d8,
0ae63de38, fcde595fb, efc756718, 91eaef5d9, ea1431c6c; then set the secret `BIOLOGY_READ_TOKEN`. `bio/qa-desk-tmp` can
be deleted.
