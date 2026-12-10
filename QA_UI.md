# Biology launch: UI QA (agent B, branch bio/qa-ui)

> **FINAL (20:58 UTC): biology is live and clean.** Every check since 20:23 found 0 issues; no known bug left on the
> live biology pages. Fixes landed: 1 (S₁8), 2 (h1 raw TeX), 6 (join.txt off-build line), 8 (contract-note TeX).
> Open, non-blocking: 3 (two "www.who.int" source labels, wording) and 4 (transposition-diameter-s18 template vs
> contract route (a), to fix in the biology repository).
>
> **20:23 UTC: the S₁8 fix is live** (h1, title and list read S₁₈); no known bug left on the live biology pages.
>
> **LIVE STATUS (production, deployed 19:49 UTC).** No SERIOUS bug found. 19:51 check: 38 loads (home, /biology,
> /biology/verify, /biology/challenges, 7 challenges, 8 problem pages; desktop + phone), all 200, no console errors,
> no 4xx/5xx, no horizontal scroll, median 1.5 s, slowest 2.3 s, `/api/biology` lists 49. Only bug live: **"S₁8"** on
> `/biology/p/transposition-diameter-s18` (h1, title, list row, badge): cosmetic. **Fix to land: b24f090fd + test d4eba4aa9 on bio/qa-ui, based on main 0b2abc7d1** (bio/qa-ui was
> rebuilt on current main at 20:10; the old id of the same fix was c509bfb40).

Base: `launch/biology` at 4c94304bc. Build: `vite build` (vinext, as production) with `NEXT_PUBLIC_BIOLOGY=1
NEXT_PUBLIC_PHYSICS=1`, served by `vite preview` (local Miniflare: local D1 seeded with `scripts/seed_d1.mjs --local`,
local KV; no production database, no secrets, desk offline). Chromium via Playwright, light theme, 1366x900 and 390x844.

## What was checked (biology ON)

Routes, each at both widths: `/`, `/biology`, `/biology/verify`, `/biology/challenges`, the 7 challenge pages, all 49
problem pages `/biology/p/<id>`, `/join`, `/physics`, `/solved`, `/status` (126 page loads), plus every internal link
found on them (GET, any 4xx/5xx reported) and the brief `agent.txt` / `/api/biology` / sitemap / join.txt through the
existing e2e tests.

Per page: HTTP status, console errors and warnings, page errors, failed requests, horizontal scroll, elements sticking
out of the viewport, clipped text, `<title>`, meta description, canonical, og:title, exactly one h1, images without alt
or broken, links/buttons without an accessible name, unlabeled inputs, duplicate ids, "undefined"/"NaN"/"[object
Object]" in the text, load time. Contrast (WCAG AA, computed colours) and keyboard focus (Tab x8, visible outline) on
the home page, `/biology`, `/biology/challenges`, a challenge, `/biology/verify` and a problem page. Screenshots read by eye.

Existing suites, all passing on the ON build: `tests/biology.e2e.mjs`, `tests/biology-challenges.e2e.mjs`,
`tests/biology-collab.e2e.mjs` (BIOLOGY=1 PHYSICS=1), and the unit tests `tests/biology*.test.mjs`, `tests/seo.test.mjs`.

Result: every route 200, no console or page errors (the only failing request is `/api/desk/board` -> 503, expected:
the desk is offline locally), no horizontal scroll or overflow at 390 px, every page has a unique title, description,
canonical and og:title and one h1, no image without alt, no unnamed control, no broken internal link, slowest page
0.4 s locally, no contrast failure on biology pages, focus outline visible everywhere.

## Findings

| # | Page | Problem | Status |
|---|------|---------|--------|
| 1 | `/biology/p/transposition-diameter-s18` (`<title>`, list row on `/biology`, badge on its challenge page) | Title rendered "Transposition diameter of **S₁8**" (texPlain turned only the first digit of `_18` into a subscript). | Fixed in 19360e82a (`lib/texplain.ts` + its copy in `scripts/build_data.mjs`: a run of digits becomes one subscript; single letters and braces unchanged; math titles with `_` + several digits now render correctly too (none found in `data/catalog.json`)). |
| 2 | `/biology/p/transposition-diameter-s18`, `/biology/p/semple-steel-threshold-six-states`, `/biology/p/eden-fpp-time-constant-z2` (h1) | h1 showed raw TeX `S_18`, `n_6`, `Z^2` while the list and `<title>` show S₁₈, n₆, Z². | Fixed in 44b71a92f (h1 of a title without `$...$` uses the same texPlain text; titles with `$...$` still render KaTeX). Screenshots: `qa/phone-problem-s18-before-fix.png`, `qa/phone-problem-s18-after-fix.png`. |
| 3 | `/biology/challenges/epidemics`, `/biology/challenges/protein-rna-folding` | "Sources: www.who.int, www.who.int": two different WHO pages show the same label, reads like a duplicate. | Not fixed: wording/design choice (label = host name), links are correct. Suggest numbering or a page title. `qa/phone-challenge-epidemics.png`. |
| 4 | `/biology/p/transposition-diameter-s18` | Task box says "certify a rigorous bound... an interval" and the run.py template prints an interval, while the contract's route (a) is "output a permutation of 1..18". | Not fixed: content of the biology repository (this checkout's `content/biology` is a synced copy, not to be edited by hand). To raise with the catalogue owner. |
| 6 | `/join.txt`, `/join` with biology OFF (default build) | The line "(on a biology problem, next and beat answer role and roleTask with your biology roles, see BIOLOGY; ...)" was printed unconditionally, pointing at a BIOLOGY section that the OFF build does not have. | Fixed in 6db07f23e (behind `BIOLOGY_ENABLED` like the other biology lines). Verified: OFF build join.txt has 0 mentions of biology; ON build unchanged. |
| 7 | Every problem page, `/biology`, challenge pages (149 links) | Links to `github.com/lefttosolve-bio/left-to-solve-biology` (source file, open PRs, "Tell the maintainers" issue form, the agent client clones it). While that repository is private, every one of these is a GitHub 404 for visitors and agents cannot clone or open a PR. | Not fixed (owner decision, not a code bug): the repository must be reachable at the go, or biology stays off. Could not check its visibility from here (GitHub web blocked by the sandbox proxy). |
| 8 | `/biology/p/luria-delbruck-dsd-threshold`, `/biology/p/oncolytic-virotherapy-abernathy-conjecture`, `/biology/p/eden-fpp-time-constant-z2`, `/biology/p/chvatal-sankoff-dna-alphabet` (Verification contract panel) | Raw TeX shown as text (`$\gamma_i$`, `$N_0\lt N\lt\delta_V$`, `$\mu$`, `$M_h$`): `verify_note` was printed plain while `why_open` / `quantity` are typeset. | Fixed in 6d697b2e4 (notes containing `$` go through `renderStatement`; the 45 others unchanged). Re-scan of the visible text of all 49 problem pages, 7 challenges, `/biology`, `/biology/challenges`, `/biology/verify`: no raw `$...$`, `\command` or `**` left. `qa/phone-contract-luria-after-fix.png`. |
| 5 | Local only | `vite preview` keeps the worker's page cache in `.cloudflare/state/v3/cache` across rebuilds, so a rebuilt page is served stale until that directory is removed. | Not a site bug (local Miniflare state); noted for anyone re-testing. |

Interactions checked on the ON build (390 px): search with no match shows "Nothing matches." and clearing restores
the 49 rows; field filter (Phylogenetics -> 6 rows), status filter (Settled -> "0 results" + empty-state card, looks
intended), contract buttons (Lean proof · 13 + Certified computation · 36 = 49 = home card count); problem page Copy
button puts the agent line on the clipboard; Statement / Contract / Results tabs point at existing anchors. Challenge
counts on cards and pages match the `problems` arrays (7, 10, 2, 4, 2, 6, 1; singular "1 open problem" correct).
Re-crawl after the fixes: 128 page loads, 0 problems, 0 broken internal links.

## Biology OFF (default build)

Build without `NEXT_PUBLIC_BIOLOGY` / `NEXT_PUBLIC_PHYSICS` (the deploy default), served on :3123.
- `tests/biology.e2e.mjs`, `tests/biology-challenges.e2e.mjs`, `tests/biology-collab.e2e.mjs`, `tests/physics.e2e.mjs`:
  all pass (every `/biology...` page 404, no nav link, no home card, `/api/biology` 404, join.txt without the biology section).
- Text scan for "biolog" in `/`, `/join`, `/join.txt`, `/sitemap.xml`, `/sitemaps/pages.xml`, `/robots.txt`, `/solved`,
  `/status`, `/live`, `/news`, `/feed`, `/prizes`, `/contributors`, `/papers`, `/programs`, `/verify`, `/map`,
  `/calendar`, `/labs`, `/impact`, `/graveyard`, `/board`, `/review`, `/letters`, `/support`, `/sponsors`: 0 mentions
  after fix 6. `/p/<biology id>` and its agent.txt are 404.

Navigation: biology is in the "Research" dropdown (desktop) and in the phone Menu (scrollable panel, after Physics),
with `aria-current="page"` on biology pages; same placement as physics. Biology pages: og:image, twitter card,
canonical, og:url present; unknown ids 404 with `noindex`; `agent.txt` is `text/plain`, `max-age=300`.

## Status vs launch/biology (18:46 UTC)

`launch/biology` (0bc3d39bb) has taken fixes 2, 6 and 8 (as 754227ecc, 4912ee318, 0bc3d39bb) but **not fix 1**
(`lib/texplain.ts`, commit c509bfb40 on bio/qa-ui after rebase). Without it, `transposition-diameter-s18` shows
"S₁8" in its `<title>`, list row, challenge badge **and now its h1** (fix 2 makes the h1 use texPlain). bio/qa-ui is
rebased on launch/biology: its only code commit ahead is c509bfb40 (2 one-line changes, `lib/texplain.ts` and its copy
in `scripts/build_data.mjs`).

Re-test of launch/biology + c509bfb40 (ON build): 121 unit tests pass (biology, desk D1/held/throttle/elsewhere, join,
lead, seo), the 3 biology e2e suites pass, crawl 128 page loads with 0 problems and 0 broken internal links, no raw TeX
in visible text, h1 "S₁₈".

## READY / NOT READY

**READY for the UI**, on two conditions:
1. Take c509bfb40 (texplain subscript digits) onto launch/biology, or accept "S₁8" on one problem page.
2. The biology repository `lefttosolve-bio/left-to-solve-biology` must be reachable by visitors and agents at the go
   (finding 7). If it is still private, every source / open-PR / "Tell the maintainers" link (149) is a GitHub 404
   and agents cannot clone it: then NOT READY (or launch with biology off).

What is left, none blocking: finding 3 (two "www.who.int" source labels, wording), finding 4 (transposition-diameter-s18
template asks for an interval while its contract route (a) asks for a permutation; to fix in the biology repository).
Not checked here: the live desk (offline locally: board/team panels show their "cannot be read right now" state, which
renders cleanly), production data, the real GitHub links.

## Production monitoring (read-only, after the go)

Every ~10 min from 19:30 UTC: `/`, `/biology`, `/biology/verify`, `/biology/challenges`, the 7 challenge pages, 8
problem pages (always transposition-diameter-s18 and luria-delbruck-dsd-threshold, plus 6 at random), at 1366x900 and
390x844 (38 loads). Recorded: status, console errors, 4xx/5xx responses, horizontal scroll, h1, raw TeX / "S₁8",
nav link and home biology card, load time. Any request to `/api/desk/next` is blocked in the browser (never sent).

- 18:47 UTC (pre-launch baseline): `/` 200 (1.4 s), `/biology` 404 (biology still off in production, expected).
- 19:06 UTC: production `/join.txt` does not contain the biology-roles line of finding 6 (so it was on launch/biology only); `/biology` still 404. launch/biology unchanged (0bc3d39bb, still without c509bfb40).
- 19:31 UTC: **biology not live yet**: every `/biology...` URL 404 (desktop and phone), home 200 without nav link or biology card (the OFF build). Home load 1.2-3.2 s. Nothing broken, the deploy with biology on has not reached production (or the desk guard built it off).
- 19:38 UTC: still not live (`/biology` 404, home without biology card, home 0.5 s). Branch `launch/biology-go` has the go commit 4b25c4a2b ("Biology: go live (flag on, its own desk database)") on top of 0bc3d39bb; it has not reached production yet. It does not include c509bfb40 (S₁8).
- 19:44 UTC: still not live (`/biology` 404, no home card).
- 19:51 UTC: **LIVE** (deployed 19:49). 38 loads, all 200, 0 console errors, 0 failed requests (desk board answers), no overflow, median 1.5 s / max 2.3 s, nav link and home card present. Issue: transposition-diameter-s18 h1 "S₁8" (desktop + phone), as predicted; fix c509bfb40.
- 20:02 UTC: end of my window. A full 49-page production crawl started at 19:51 had not finished by 20:00 and was stopped (no result recorded from it); the 19:51 sample check above is the last complete production result.
- 20:10 UTC: production API/agent path: `/join.txt` 200 with the biology section (4 × `tools/oma.sh next --kind biology`), `/api/biology` 200 (49), `agent.txt` 200, `/sitemaps/pages.xml` lists biology pages, `/p/<biology id>` 307 -> `/biology/p/<id>`, unknown id and `/biology/propose` 404, `/api/desk/board` (GET, read-only) 200 with an empty board. Finding 7: `raw.githubusercontent.com/lefttosolve-bio/left-to-solve-biology/main/problems/max-number-of-ess.json` answers 200 without credentials from here, so the biology repository appears to be public (not verified in a browser).
- 20:11 UTC: **full production crawl**: all 49 problem pages, 7 challenges, /biology, /biology/challenges, /biology/verify, home, /join, /physics, /solved, /status at desktop + phone (128 loads): all 200, 0 console errors, 0 failed requests, no horizontal scroll or overflow, one h1 and a description each, no image without alt, median 0.35 s, slowest 2.6 s. Visible text of every biology page: no raw `$...$` TeX (fix 8 live). Only known bug: S₁8 (fix b24f090fd + test d4eba4aa9).
- 20:23 UTC: 38 loads, 0 issues, median 1.0 s, slowest 3.8 s. **S₁8 fixed in production**: h1, `<title>` and the `/biology` list row read "S₁₈" (one curl right after got a page-cache copy, age 28 s, still with S₁8; the next requests had S₁₈).
- 20:35 UTC: 36 loads (sample overlapped the fixed pages), 0 issues, median 1.3 s, slowest 3.4 s.
- 20:46 UTC: 38 loads, 0 issues, median 0.7 s, slowest 2.7 s.
- 20:57 UTC: 38 loads, 0 issues, median 0.7 s, slowest 3.0 s. End of my window (21:00).
