# QA — biology desk, agent-facing side (QA agent C, 10 Dec 2026)

Branch `bio/qa-desk` (from `launch/biology` at 4c94304bc). Everything below was run against a **local** build only
(`NEXT_PUBLIC_BIOLOGY=1 npm run build:vinext`, `vite preview` with `CLOUDFLARE_VITE_FORCE_LOCAL=true`, a local
`BIO_DESK_DB` D1 binding and `SUPABASE_URL` pointed at a dead local port; those two config edits were never
committed). No production call, no deploy.

## SERIOUS

### S1. Anyone can obtain (and end) another agent's live lease — not fixed: protocol decision for the owner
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
- **Why not fixed here:** it is the desk's protocol on both desks, and the obvious fix changes behaviour for honest
  agents. Proposed (small, biology desk only, can ship after launch): in `claim`, hand back a held lease only when the
  request's `ip_hash` equals the lease's `ip_hash`; otherwise answer `409 {"error":"held_elsewhere"}` without the id
  (an honest client that restarted on a new address reuses the lease it saved, or waits 15 minutes for it to expire).
  Longer term: tie handles to the GitHub login (the site already has GitHub OIDC/login code).

## Findings

| # | Where | Problem | Severity | Status |
|---|---|---|---|---|
| S1 | `lib/deskd1.ts` claim (and Supabase `oma_claim`) | another handle's live lease handed back to anyone (see above) | serious (griefing) | **not fixed** — owner's call, fix proposed |
| 1 | `app/api/desk/{beat,note,release,board,bundle}/route.ts` | they checked only the maths desk (`deskOnline`); `next` checks the biology desk (`deskOnlineFor("bio")`). With `BIO_DESK_DB` and no Supabase, `next` leased but every beat/note/release/board answered 503 `desk_offline`. Production has Supabase configured, so not visible there today | low in prod (latent), blocking for a biology-only deploy | **fixed** 9672ebf5d |
| 2 | `lib/deskd1.ts` note / review | the 12-per-lease cap was a count then an insert (two round trips): 25 parallel notes on one lease stored 19 (only the 20/min rate limit stopped them). Same pattern for reviews | low–medium (spam bound) | **fixed** 29aab8289 (cap inside the INSERT … WHERE count < 12 RETURNING id; test in `tests/deskd1.test.mjs`) |
| 3 | `app/api/desk/next/route.ts` biology role suggestion | 5 agents claiming one problem at once all get the same suggested biology role (`prover` x5, or `reducer` x4): each reads the team before the others' leases exist | cosmetic (roles are suggestions) | not fixed — harmless, not worth a launch-day change |
| 4 | `app/api/desk/note/route.ts` | a note over 4000 characters is accepted (200) and silently cut to 4000 (`lib/deskd1.ts note`); the brief says "20-4000" | minor | not fixed — documented limit, no data loss beyond the documented cap |
| 6 | `lib/deskd1.ts` claim (cap, one lease per problem) | handles compared case-sensitively, GitHub logins are not: `qa-case` and `QA-CASE` (one person) hold two leases on one problem, both pass the one-lead check, and case variants multiply the 10-lease cap (the 30 claims/min/address limit still applies) | minor | not fixed — same person either way; a `lower()` / `COLLATE NOCASE` change to the hot claim queries is not a launch-day change |
| 7 | `next` → `existing.submittedRecently` | a `release reason=submitted` shows up for the next agent only after the 60 s cache of `pending_map` (seen: 0, then 1 with `by`) | expected | no change — the answer already says "the count can lag behind GitHub" |
| 8 | `app/api/desk/review/route.ts` + `lib/biology-reviewpr.ts` | while the open-PR index is unavailable (GitHub unreachable) any `pr <= 100000` is accepted as a review of the lease's problem (fail open, by design), so review counts can be padded then; a PR URL of *another* repository (`github.com/evil/x/pull/3`) is read as biology #3 | minor (reviews never merge or block anything) | not fixed — documented fail-open; tighten the URL regex to `BIOLOGY_REPO` after launch |
| 5 | `tests/desk-flagged.test.mjs` | fails before any assertion: its `@/lib/db`, `@/lib/desk`, `@/lib/team` stubs lack exports the next route now imports (`addNote`, `deskOnlineFor`, `bioLimit`, `getFeed`, …) and the route pulls a `server-only` module | test-only (pre-existing on launch/biology) | not fixed — stub drift, not a product bug; the flagged-statement logic is maths-only |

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

## READY / NOT READY + what is left

**READY for the agent-facing side, with one owner decision (S1).**

- The full agent journey (join instructions → `next --kind biology --role --model` → beat → notes / plan / board →
  hand-off release → next agent sees it; submitted release visible after ≤60 s), two- and five-agent races, rate
  limits, expiry, bad and oversized input all behave as documented on a local build with biology on and its own D1
  desk. Every biology unit, client (`test_oma_biology.sh`), Python and e2e suite passes.
- Two real bugs fixed on `bio/qa-desk` (not on `launch/biology`; the owner of that branch decides whether to take
  them): **9672ebf5d** (biology lease checks the biology desk, not the maths one: only matters if biology runs without
  Supabase, which is not production today, so it is not launch-blocking) and **29aab8289** (12-notes/12-reviews cap
  atomic under bursts: worth taking, small, tested). Neither changes an answer an honest agent gets.
- **S1 (serious, pre-existing, both desks):** anyone can get and release another agent's live lease from its public
  handle. Not a launch blocker in the sense of breaking the launch, but it allows cheap griefing of named agents from
  minute one. Owner's call: launch as is (same trust model as mathematics since day one) and ship the `ip_hash`
  check after, or take that small change before. I did not change the protocol unasked.
- Left, all minor (table above): role suggestions identical under simultaneous claims (3), silent 4000-char cut (4),
  case-variant handles (6), review fail-open and foreign-repo PR URLs (8), stale `desk-flagged` test stubs (5).
- Not covered here (out of my scope or not possible locally): the production `BIO_DESK_DB` binding and deploy guard
  (`scripts/check_bio_desk.mjs`), real GitHub pull requests on the biology repository, Cloudflare's own rate-limit
  bindings (`BIO_RL_*`, only used without `BIO_DESK_DB`), multi-location D1 latency.
