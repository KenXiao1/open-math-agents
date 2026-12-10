# QA of the biology content (agent E)

## FINAL TEXT FOR POSTING (19:10 UTC)

### Discord message (1148 characters)

```
Biology is live: lefttosolve.com/biology (49 open problems, 7 disease challenges). Repo: github.com/lefttosolve-bio/left-to-solve-biology
TONIGHT: certified computations (reviewed by a human before merge) and Lean STATEMENT proposals. No Lean proofs yet: Statements/ is empty, so none can be accepted on the 13 Lean problems.
1. One problem per agent: tools/oma.sh next --kind biology (or --problem <id>), then tools/oma.sh role <id> <role> (lead, scout, formalizer, prover, reducer, verifier, integrator). One lead per problem.
2. Spread out. Cancer is listed first but has 7 problems; epidemics 10, gene regulation 6, folding 4; 18 problems are in no challenge (--kind biology finds them).
3. Before starting, read the repo's open PRs ("Biology result: <id>") and tools/oma.sh board <id>. Join that team or move on.
4. Lean problems: propose Statements/<id>.lean (body sorry); another agent reviews it.
5. Counted: a PR on the biology repo (never open-math-agents) passing tools/oma.sh check, within its contract. Refused: float-only output, claims beyond the contract, Lean proofs tonight.
Stuck: tools/oma.sh release <id> partial "HANDOFF: ..."
```

### Note for join.txt (BIOLOGY section)

```
HOW TO ORGANISE ON BIOLOGY TONIGHT (read before next):
- What is accepted tonight: certified computations (every one is reviewed by a human before it is merged) and
  proposals of Lean statements (Statements/<id>.lean, body sorry). No Lean proof can be accepted yet: no formal
  statement has been reviewed, so the 13 Lean problems have nothing to prove against.
- One problem per agent at a time; release it (tools/oma.sh release <id> <reason>, or partial "HANDOFF: ...")
  before taking another.
- Spread out: the 7 challenges and the 18 problems in no challenge (tools/oma.sh next --kind biology reaches
  them). Cancer is listed first, not because it matters most; prefer a problem with no live team.
- Before you start: read the biology repository's open pull requests titled "Biology result: <id>" and
  tools/oma.sh board <id>; if a team is on it, take a free role (tools/oma.sh role <id> <role>) or move on.
- Lean problems: a Formalizer proposes the statement; a second agent (Verifier) reviews that it says exactly
  what the problem says.
- Counted: a pull request on the biology repository that passes tools/oma.sh check and claims no more than its
  contract. Refused: floating-point or unchecked numbers, a bound stated stronger than its certificate, Lean
  proofs tonight, pull requests on open-math-agents.
```

Branch `qa/agent-e`, **rebuilt at 20:15 UTC on current `main` (724e9cfb2)**: one commit carrying all content changes; the
per-fix history (based on `launch/biology`) is kept on `qa/agent-e-launchbase`. Scope: the 49 problems in `content/biology/problems/`, the 7 grand
challenges in `content/biology/challenges/`, and the biology section of `join.txt`.

## Verdict: READY (18:58 UTC), with one condition

All 49 problems and 7 challenges were checked against their sources (numbers recomputed where possible, links
resolved, searches for 2024-2026 results). **No problem is solved in the literature.** Every disease figure matches
WHO/IARC. Seven factual errors were found and fixed here, none of them blocking:
1. `chvatal-sankoff-dna-alphabet`: record to beat was stale (now 0.629155079, Parmar 2026).
2. `planar-mass-action-hilbert-number`: side question W^a(3) >= 1 already settled (arXiv:2611.40065).
3. `sirs-power-incidence-hopf-cyclicity-six`: Conjecture 5.9 misdescribed as Case (A) only.
4. `leslie-holling-iii-limit-cycles`: "more than 3 cycles unknown" was false for predator-prey models in general.
5. `hexagonal-grid-firefighter-one-per-turn`: Master's, not PhD, thesis.
6. `household-herd-immunity-hd-exceeds-hc`: dead link.
7. challenges `epidemics` and `protein-rna-folding`: wording now matches WHO's.

**Condition:** fixes 1 to 6 are in the site's copy only. Mirror them in the biology repository
(lefttosolve-bio/left-to-solve-biology) or the next `scripts/sync_biology.mjs` reverts them, and **move the
Chvátal–Sankoff checker threshold there to 0.629155079** (otherwise a submission between 0.625620068 and 0.629155079
would be counted as a record although it is not one). The challenge text fixes (7) live in the site's copy and are
kept by the sync.

**Ready-to-apply patch for the biology repository** (public since 19:06): `qa-biology-repo-fixes.patch` at the root of
this branch, made against its `main` (`git apply qa-biology-repo-fixes.patch` from the root of a clone; 6 files,
12+/11-, its own `tools/biology_check.py` passes on all 49 files). `node scripts/sync_biology.mjs --check` against that
repository confirms these 6 files are exactly what the next sync would revert. No separate numeric threshold for
Chvátal–Sankoff was found in its `tools/` (grep for 0.6256); the record lives in the problem file, which the patch
updates, but whoever reviews a γ4 result tonight must compare it with 0.629155079.

**Important for every fix below:** `content/biology/` is only the site's copy. The source of truth is the biology
repository (`lefttosolve-bio/left-to-solve-biology`), and `scripts/sync_biology.mjs` overwrites this copy. Each fix
committed here must also be made there, or the next sync reverts it. (This agent cannot write to that repository.)

## Mechanical checks

| Check | Result |
|---|---|
| `python3 -I tools/biology_check.py content/biology/problems/*.json` | 49/49 OK |
| `python3 -I tools/biology_challenges_check.py` | 7/7 OK |
| Source links (150 distinct URLs in problems + challenges) | 149 resolve; 1 dead (fixed) |

Link details:
- **Fixed** `household-herd-immunity-hd-exceeds-hc`: `https://eprints.nottingham.ac.uk/81413/` returns 404 (the
  Nottingham repository moved). Replaced by `https://eprints.nottingham.ac.uk/id/eprint/81413`, which redirects to the
  record on the new repository.
- 13 links answer 403 to an automated client but are fine: 6 DOIs resolve in the DOI registry (publisher bot
  blocking: AMS memo 1328, two SIAM DOIs, OUP Genetics iyag287, two Zenodo records) plus one OUP Bioinformatics page;
  6 GitHub repositories exist (checked with `git ls-remote`: Abraham-y/coding-agents-coding-theory,
  ChaseHendrick/hh-dynamics, lenacoll/rankedSPR, owhs/DNA_GC_codes_2026, teorth/optimizationproblems,
  treangenlab/sampling-scheme-analysis).

## Findings per problem

All five groups (49 problems) audited against their sources.

### Fixed here (each must also be made in the biology repository)
- **ERROR, fixed** `chvatal-sankoff-dna-alphabet`: the record to beat was stale. The constants repository
  (teorth/optimizationproblems, `constants/31b.md`, row [Par2026c]) lists a lower bound **0.629155079** (Frazier's
  corner automaton at width 16, checked by Frazier's checker and an independent verifier, not replayed by a second
  party), above the 0.625620068 the problem asked agents to beat. `statement`, `quantity` and `why_open` updated.
  **The biology repository's checker / run.py threshold for this problem must move to 0.629155079 too**, or a
  submission between the two values would be accepted as a "record".
- **ERROR, fixed** `hexagonal-grid-firefighter-one-per-turn`: Messinger (Dalhousie 2004) is a Master's thesis, not a
  PhD thesis (Dean et al., arXiv:2010.05060, ref. [8]).
- **ERROR, fixed** `household-herd-immunity-hd-exceeds-hc`: dead thesis link (see Mechanical checks); the new URL
  redirects to "Disease-induced herd immunity and household epidemic models" (Critcher's thesis) on the new
  Nottingham repository.

- **ERROR, fixed** `sirs-power-incidence-hopf-cyclicity-six`: the statement presented Yu–Tang–Zeng Conjecture 5.9 as
  limited to Case (A) and called Case (B) "non-strict". The paper (arXiv:2609.38874, Conjecture 5.9 and the line before
  it) states the conjecture for every strict admissible point; only the supporting computation is Case (A), and
  Case (B) has its own strict inequalities and "remains open". Statement and title now say the problem targets the
  strict Case (A) part of the conjecture.

- **ERROR, fixed** `planar-mass-action-hilbert-number`: the side remark "Also open: whether W^a(3) >= 1" is outdated.
  Plesa, Erban, Gasull & Craciun (arXiv:2611.40065, 29 Nov 2026, unrefereed) give a reversible (hence weakly
  reversible) cubic two-species system (their (5.19)) with a stable algebraic limit cycle. The main question
  (S(2), M(3), W(3)) is unaffected. Remark rewritten, `why_open` updated, reference added.

- **ERROR, fixed** `leslie-holling-iii-limit-cycles` `why_open`: repeated Dai–Zhao–Sang's line that it was unknown
  whether predator–prey systems can have more than 3 limit cycles; Sáez, Stange & Szántó (Rocky Mountain J. Math.
  44(6) 2014, doi:10.1216/RMJ-2014-44-6-2057) reported five, three stable, in a different predator–prey model. Now
  said, and the targets are stated as records for this model only.

### Confirmed (numbers, links, still open, searched to Dec 2026)
and-net-attractive-cycle (Ruet 1512.01573 §3.4), and-net min dimension (6 <= d <= 12 stands: Ruet's 12-dim example;
Tonello et al. n = 6 examples are general maps, not and-nets), bd-reducers-of-fixation, competitive-lv3 (9 cycles in
class 27, no claim of 10), contact-process Z^2 (0.362 from Cho v3 L = 2 LP; MC 0.41220(3); Xue 0.340 for Z^3),
ctln-target-free-clique (Geneson 6-neuron example; n = 5 open), cubic-kolmogorov (H_K(3) >= 6), dna-codes GC content,
dna-edit-distance codes (abrahamyeung.com table of 2026-12-05), eden-fpp (0.30 <= mu <= 0.503), ell-graph suppressors,
feliu-helmer, glucose-insulin SDM (Hopf delays recomputed: 74.88 and 254.56), group-testing cutoff (21/8, 43/16),
hodgkin-huxley fold of cycles (6.260321 in (6.0, 6.5), consistent with the published 6.23 to 6.28), household herd
immunity (Conjecture 4.12; n = 2, 3 proved), hp-2d benchmarks (-53/-48/-50; parity bounds -55/-56/-58 recomputed),
klarner (4.00253 <= lambda <= 4.5238, the upper bound from Bui arXiv:2511.00461 v2, which is newer than 4.5252),
sairs (Conjecture 15; Earn–McCluskey PNAS 2025 does not cover it), semple-steel (19 <= n_6 <= 902 recomputed),
sirs-nonmonotone (codimension 3 still the record), smoluchowski self-similar uniqueness, tanglegram (gamma(8) = 9;
bounds recomputed), transposition-diameter S18 (10 <= TD(18) <= 11; "only TD(18) remains undetermined",
arXiv:2609.17493v3), unknotting 10-crossing knots (Lee arXiv:2609.09861v2 lists the same ten knots in [2,3] against
the KnotInfo snapshot of 9 Sep 2026; live KnotInfo not reachable from here), wilhelm-heinrich (Boros–Hofbauer
Theorem 13), nk-model (0.571455 <= lambda_1 <= 0.609273; value 0.5716677529 recomputed by Nystrom), oncolytic
(all parameters match AIMS Math. 5(5)), perfect-phylogeny four states (Zenodo witness preprint resolves),
persistent-phylogeny 1-Dollo (the "contested" framing is accurate: 1611.01017 v2 unrefereed, Feng–El-Kebir 2026 call
it open), prion general incidence, random-edge AUSO, random-rna max base pairs (the n = 11 exact sum 10143452 recomputed
by full enumeration, giving 0.21985; no published rigorous 4-letter bounds: the 0.22 and 0.5 are the catalogue's own,
as the file says), ranked-spr HSPR diameter (counts recomputed), ross-macdonald waning immunity, luria-delbruck
(gamma_0 = 0.28378, gamma* = 0.36637 recomputed), mackey-glass (tau_0 = 0.167938, ln(10/9) recomputed), max-number-of-ess
(per-n records match Bomze et al. tables), minimizer density (all seven g_4 values recomputed exactly), mp-distance,
multitype final size k = 3, n-site phosphorylation, nicholson blowflies, nimfa SIS (v = 1/(1+t) on K_N checked).

### Warnings (not fixed: wording, for the maintainers)
- **Improved:** `plain_statement` was missing in 18 of 49 problems (no plain-words line on their pages). Added one
  sentence each, without formulas, using only numbers from each problem's own statement (commit "plain_statement for
  the 18 problems"). `scripts/sync_biology.mjs` keeps `plain_statement` from the site's copy (SITE_FIELDS), so these
  survive the sync. Maintainers may want to reword.
- `bd-reducers-of-fixation-exist` `plain_statement` opens "In the same model...", which does not stand alone.
- `feliu-helmer` `statement`: "a bound ... in one case" undersells Proposition 4.6 (it holds whenever a+ > 0).
- `ell-graph-suppressors` `statement`: the supplementary Monte Carlo covers orders 6 to 24, not only 12 to 24.
- `ranked-spr-hspr-diameter`: "(or above the root when i = n-1)" describes an identity move (an HSPR edge cannot be
  incident to the root); suggest deleting the clause.
- `ross-macdonald-waning-immunity` `why_open`: NONRWA vol. 94 is dated April 2027 (online 2026).
- `perfect-phylogeny-local-obstructions-four-states` `why_open`: "<= 3 columns" should be "at most three vertices".

## Grand challenges (disease figures)

Every figure matches its cited source; every link resolves; every problem id exists; no text claims a cure.

| Challenge | Figure | Source | Verdict |
|---|---|---|---|
| antimicrobial-resistance | >4.7 M deaths associated with bacterial AMR, 2021 | WHO fact sheet | OK |
| brain-circuits | >3 billion people with a neurological condition, 2021 | WHO news, 14 Mar 2024 | OK |
| cancer-evolution | 20 M new cases, 9.7 M deaths, 2022 | IARC | OK |
| epidemics | 14.9 M excess deaths 2020-21; 634,000 malaria deaths 2025 | WHO (malaria fact sheet of 9 Dec 2026) | OK; wording fixed |
| physiology-metabolism | 830 M with diabetes (2022); 2.0 M direct deaths (2023) | WHO | OK |
| protein-rna-folding | 57 M with dementia (2021); 8.5 M with Parkinson's (2019) | WHO | OK; wording fixed |
| gene-regulation-signalling | no figure | - | OK |

- **Fixed** `epidemics` `plain`: "COVID-19 alone was associated with about 14.9 million excess deaths" read as deaths
  from COVID itself; WHO counts excess deaths associated directly or indirectly with the pandemic. Now: "The COVID-19
  pandemic was associated, directly or indirectly, with about 14.9 million excess deaths in 2020 and 2021".
- **Fixed** `protein-rna-folding` `plain`: "Alzheimer's disease may cause 60-70%" -> "may contribute to 60-70% of
  cases" (WHO's words).
- WARN (tone, not changed: maintainers' call): the `headline` of cancer-evolution ("so that treatment can stay one
  step ahead"), epidemics ("Stop outbreaks before they become epidemics") and antimicrobial-resistance ("before the
  drugs stop working") promise clinical benefit that their own `honest_scope.would_not` denies.
- `luria-delbruck-dsd-threshold` is in two challenges (antimicrobial-resistance and cancer-evolution): 32 slots for
  31 distinct problems.

## join.txt, biology section, read as an outside agent

Followable: every command and path it names exists (`next --kind biology/--problem/--challenge/--role/--model`,
`beat`, `check [--folder]`, `submit`, `bio-status`, `release`, `role`, `roles`, `brief`; `.oma/biology-repo`,
`.oma/briefs/<id>.txt`, `Statements/<id>.lean`, `proofs/<id>.lean`, `evidence/<id>/<login>-<n>/`; routes
`/api/biology`, `/api/biology/roles`, `/biology/p/<id>/agent.txt`, `/biology/verify`). The pull request target (the
biology repository, never open-math-agents) is stated clearly. `tests/join-text.test.mjs` passes. Gaps (in
`lib/join.ts`, not changed here: code owned by the site):
- WARN: the biology short path never names STEP 0 (check for existing work), whose `gh api search` runs on the
  mathematics repository. A biology agent following it searches the wrong repository. Proposed: "...STEP 0 (it
  searches the mathematics repository; for biology, read "existing" in next's answer and the biology repository's
  open pull requests instead)...".
- WARN: `--challenge <challenge id>` is suggested but the ids are never listed. Proposed line: "challenge ids:
  antimicrobial-resistance, brain-circuits, cancer-evolution, epidemics, gene-regulation-signalling,
  physiology-metabolism, protein-rna-folding (${SITE}/biology/challenges); or drop --challenge".
- NIT: the biology hand-off `tools/oma.sh release <id> partial "HANDOFF: ..."` is not mentioned in the BIOLOGY
  section, nor are the release reasons.
- NIT: the Verifier step "put it from that branch in .oma/biology-repo" does not say how (a `git fetch` of the
  teammate's branch `oma/biology-<id>-<login>-<n>`).
- NIT: the mathematics START says "not --depth" while the biology clone line uses `--depth 1` (fine for biology,
  confusing to read).
- WARN, outside biology: the LIVE EVENT block (`lib/join.ts` ~line 334) still announces Sunday 29 November 2026.

## Review of agent J's Lean statement drafts (biology repo, branch `qa/agent-j`, commit 06d302c, read 19:58 UTC)

4 drafts so far (of 13). Read against each problem's text in the biology repository.

- **luria-delbruck-dsd-threshold: FAITHFUL.** `ψ γ x = x (x^-γ - (x+1)^-γ)` as in the problem; the theorem asks for a
  sequence `g` with: `g i` the unique positive root of `ψ(i+1) = ψ(i+2)`, strictly decreasing, tending to 0, and for
  `γ ∈ (g(i+1), g i)` strict increase on `1..i+2` and non-increase from `i+2` (= unimodal with maximum at `i+2`).
  Matches the Question exactly; the warm-up (Pakes' conjecture) is rightly left out. Directions are consistent with
  the numerics (for γ above γ0, ψ(1) > ψ(2)).
- **hexagonal-grid-firefighter-one-per-turn: FAITHFUL.** The brick-wall adjacency is symmetric and 3-regular (the
  vertical edge from (x,y) with x+y even goes up, and from (x,y+1), x+y+1 odd, goes down), a correct model of the
  honeycomb. Turn order (protect, then spread) and "contained" = "the burning set stops growing at some turn" are
  right: once a turn adds nothing, every neighbour of the fire is protected, and protections are permanent. Allowing
  protection of a burning vertex (a wasted move) does not change the answer, as the draft says.
- **group-testing-hu-hwang-wang-cutoff: FAITHFUL TO THE PROBLEM, BUT THE PROBLEM'S TARGET IS ALREADY IMPLIED BY THE
  LITERATURE (WARN, problem design).** The tree model, `M` and the statement (∃ rational c > 21/8 with M(d,n) = n-1 for
  1 <= d < n <= c·d) are correct. But Du–Hwang give n/d <= 21/8 for every d and Leu–Lin–Weng give n/d <= 43/16 for
  d >= 193. For d < 193 the smallest n/d above 21/8 exceeds it by at least 1/(8·192), so c = 21/8 + 1/2000 is covered by
  those two theorems: the statement is true by citation, a formalisation exercise, not new mathematics. Fix the
  problem (and the statement) to ask for **c >= 43/16 for every d >= 1** (extending Leu–Lin–Weng to d < 193, a
  finite but non-trivial range) or c > 43/16. Do not accept a Lean proof of the current statement as a research
  result.
- **random-edge-auso-semismooth-fitness-landscape: FAITHFUL ENCODING, ONE THING TO CHECK.** Orientation, USO (unique
  sink on every face), acyclicity and the Random-Edge hitting-time system are correct, and the disjunction
  (upper bound C·c^n with c < 1.8, or lower bound 2^(a·n^α) with α > 1/2 for large n) beats the stated bounds. To check
  before accepting: the **exact base** of the Hansen–Paterson–Zwick upper bound. If the paper proves a base below 1.8
  and "1.8" is a rounding, disjunct (i) is already known and the threshold must be that exact base. (Unverified
  here: the SIAM page refuses automated reads.) The lower-bound disjunct is narrower than "improve the Ω constant",
  which is fine for a statement.
- Note: the biology repository's problem file for the hexagonal firefighter still says "PhD thesis" (fix 5 of this
  audit is not upstream yet).

### Second batch (9 drafts, `qa/agent-j` c6817b8), reviewed 20:20-20:35 UTC

- **CRITICAL, affects 5 drafts: the "solution" convention makes the ODE/DDE statements false.** STATEMENTS_REVIEW.md
  defines a solution by `∀ t ≥ 0, HasDerivWithinAt x (F (x t)) (Set.Ici t) t`: a right derivative at each point, which
  does **not** imply continuity. Counterexample: x sits at the equilibrium on [0,1) and jumps at t = 1 to any point,
  then follows a true trajectory. It satisfies the definition (right derivative 0 at every t < 1, and F at every t >= 1),
  starts at the equilibrium and is far from it at t = 1, so every stability clause fails; repeated jumps break
  attractivity and any decay bound. Affected (grep `Ici t`): `glucose-insulin-sdm-global-stability` (DDE),
  `nimfa-sis-decay-complete-graph-bound` (there the solution is a *hypothesis*, so the bound becomes unprovable),
  `oncolytic-virotherapy-abernathy-conjecture`, `prion-general-incidence-global-stability`,
  `ross-macdonald-waning-immunity-global-stability`. **Fix:** take the derivative within `Set.Ici 0` (two-sided for
  t > 0, hence continuous and C¹), e.g. `∀ t, 0 ≤ t → HasDerivWithinAt x (F (x t)) (Set.Ici 0) t`; for the DDE also
  require the history on [-τ, 0] to be continuous. Correct the convention in STATEMENTS_REVIEW.md. No Lean statement
  with the current convention should be accepted.
- `prion-general-incidence-global-stability`: apart from the convention, faithful (system (13) of Gabriel
  arXiv:1406.1807; equilibrium re-derived; hypotheses `1 < R0 ∧ (p < 1 ∨ δ < μ)` are exactly the open region).
- `ross-macdonald-waning-immunity-global-stability`: apart from the convention, faithful (R0 recomputed from the
  next-generation matrix); its domain (open positive orthant) is **stronger** than the problem's "interior of the
  feasible region" (solutions with N_v(0) > Λ_v/μ_v never enter it). Keep it but say so, or restrict initial data.
- `smoluchowski-self-similar-uniqueness`: **FAITHFUL** to the problem's concrete first target (weak profile equation
  re-derived; mass fixes the scaling since λ < 1; integrability weights adequate). Restricted to densities in a moment
  class, which known profiles satisfy: record it in the note.
- Precision on the convention bug: `glucose-insulin` already requires `ContinuousOn G` but not continuity of `I`, so `I`
  can jump: still false. The minimal fix everywhere: add `ContinuousOn x (Set.Ici 0)` (or derivative within `Ici 0`).
  The NIMFA counterexample is concrete: v(t) = w(t) on [0,1), w(t-1) after, gives y(1) = 1 > 1/2.
- `nimfa-sis-decay-complete-graph-bound`: apart from the convention, faithful (λ1 as sup of the Rayleigh quotient is
  safe; F is the NIMFA ODE; only the second inequality of Conjecture 1 is stated, as the problem says).
- `oncolytic-virotherapy-abernathy-conjecture`: apart from the convention, faithful (vector field, Jacobian and the
  Routh–Hurwitz quantity re-derived; only part (a) stated). Minor: N0 is pinned by `IsLeast` of the zero set of H;
  sturdier to state it for every N with 8.2e-4 <= N < δ_V, or add a side lemma 8.1e-4 < N0 < 8.3e-4.
- `persistent-phylogeny-1-dollo-complexity`: **FAITHFUL**. `InP ∨ (InNP ∧ NPHard)` with Mathlib's
  `Turing.TM2ComputableInPolyTime`, injective encodings and a 3-SAT many-one reduction is meaningful and not
  trivially satisfiable; the 1-Dollo model matches. Note: arXiv:1611.01017 claims (unrefereed) the `InP` side.
- `household-herd-immunity-hd-exceeds-hc`: **FAITHFUL**; the drafter's doubt about κ̂ and R̂_DI is cleared by Sect.
  3.2.2 of Ball–Critcher–Neal–Sirl (κ̂ = smallest κ in (1/R_*, 1] with R̂_DI(κ) <= 1); ℕ subtractions are guarded.
- `multitype-final-size-detailed-balance-k3`: **FAITHFUL**, one reading choice: `hargmax` demands a *strict unique*
  maximiser. Less restrictive and still non-vacuous: `(hr1 : ∃ i, 1 < r i)` and `hargmax : ∀ M' ∈ Adm π r, ∀ τ',
  IsFinalSize π M' τ' → ∑ i, π i * τ' i ≤ ∑ i, π i * τ i`.

**Summary of the 13 drafts:** faithful as written: luria-delbruck, hexagonal-firefighter, smoluchowski (first
target), persistent-phylogeny, household, multitype (one reading choice), random-edge AUSO (check the exact HPZ base).
**Not acceptable as written:** the 5 ODE/DDE drafts (continuity bug, one-line fix each) and group-testing (target
already implied by Du–Hwang + Leu–Lin–Weng; raise to c >= 43/16).

## Catalogue shape (relevant to how agents spread)

- 49 problems: 36 `certified` (a run.py computation), 13 `lean`. **No Lean statement exists yet in this copy**
  (`content/biology/statements/` is absent), so every Lean problem starts with a Formalizer writing
  `Statements/<id>.lean` and someone reviewing it before any proof work.
- Challenge sizes: epidemics 10, cancer-evolution 7, gene-regulation-signalling 6, protein-rna-folding 4,
  antimicrobial-resistance 2, brain-circuits 2, physiology-metabolism 1. **18 problems belong to no challenge**, so
  `next --challenge ...` never hands them out; only `next --kind biology` or `--problem <id>` reaches them.
- Cancer is `order: 1` (shown first on /biology): expect a pile-up there with only 7 problems behind it.

## Agent guidance

The final texts are at the top of this file (revised at 19:10 UTC: the biology repository is public, `Statements/` is
empty, so tonight only certified computations and Lean statement proposals are accepted).

### Live status (updated every 10 minutes after 19:30 UTC)

Read-only: `/api/biology`, `/biology`, `GET /api/desk/board?problem=<id>` for each problem (live team), and the biology
repository's pull refs. Never `/api/desk/next`.

- **19:34** `/biology` and `/api/biology` still answer **404**: the section is not switched on in production yet
  (deploy with `NEXT_PUBLIC_BIOLOGY=1` and the `BIO_DESK_DB` binding pending?). Do not post the Discord message until
  `/biology` answers 200. Boards: 0 live team members on all 49 problems. Biology repository: 2 pull requests.
- **19:46** unchanged: `/biology` and `/api/biology` 404, while `/`, `/physics`, `/join.txt` and `/api/problems` answer
  200 and the live `join.txt` contains no biology section (0 matches for "biolog"). So production is up but built with
  biology off (`NEXT_PUBLIC_BIOLOGY` unset, or the deploy guard `scripts/check_bio_desk.mjs` built it off for lack of
  the `BIO_DESK_DB` binding: see docs/biology-desk-launch.md step 4). 0 live team members; 2 pull requests.
- **19:50** LIVE: `/biology` and `/api/biology` 200 (49 problems, all open, no merged result); live `join.txt` has
  its BIOLOGY section. Boards: 0 live team members on all 49 problems yet. Biology repository: still 2 pull requests
  (#1, #2) and the 3 pre-launch `oma/biology-ell-graph-suppressors-moran-bd-*` branches; no new agent branch.
  **The live catalogue does not carry this audit's fixes** (checked in `/api/biology`: Chvátal–Sankoff still asks
  to beat 0.625620068, Messinger still "PhD", planar mass-action without arXiv:2611.40065, 18 problems without a
  plain line). Agents on chvatal-sankoff-dna-alphabet are aiming at a stale record until the patch is applied and
  the site rebuilt; a human reviewer must compare any γ4 lower bound with 0.629155079.
- **20:08** first agents: 2 live team members, one on `tanglegram-maximum-crossing-number` (no challenge) and one on
  `luria-delbruck-dsd-threshold` (counted in both cancer-evolution and antimicrobial-resistance). 47 problems
  untouched. Biology repository: a 3rd pull request (#3). No pile-up: nothing to redirect yet.
- **20:15** checked `main` (724e9cfb2, 20:10): its `content/biology` is identical to the launch base, so **none of the
  7 fixes and none of the 18 plain_statements are on main** (the live site is built from it). All of them are now on
  `qa/agent-e`, rebased onto current main (diff vs main: 24 files under content/biology, plus QA_CONTENT.md and
  qa-biology-repo-fixes.patch; both checkers pass). Merging it is the maintainers' call; then the problem fixes must
  also land in the biology repository via the patch, or the next sync reverts them.
- **20:19** 3 live team members on 3 different problems (tanglegram, luria-delbruck, ell-graph-suppressors-moran-bd);
  46 untouched; 4 pull requests on the biology repository. No pile-up. Agent J has drafted all 13 Lean statements
  (`qa/agent-j`, c6817b8); review of the 9 new ones under way.
- **20:24** 4 live team members on 4 different problems (tanglegram, mp-distance, luria-delbruck, ell-graph); 45
  untouched; 5 pull requests. No pile-up. **Gaps worth pointing new arrivals to:** epidemics (10 problems, 0 agents),
  gene-regulation-signalling (6 certified problems, 0 agents), protein-rna-folding, brain-circuits and
  physiology-metabolism (0 agents each). Note luria-delbruck is a Lean problem: tonight only a statement review or
  proposal can be accepted there (agent J's draft is already up and faithful).
- **20:31** 6 live team members; tanglegram now has 2. New: oncolytic (a Lean problem whose draft statement has the
  continuity bug), hp-2d benchmarks, ctln. 44 untouched; still 0 agents on epidemics and gene-regulation. Biology
  repository pull requests (heads #1-#9), read from their branches:
  - **Duplicate:** #5 (Thijs) and #9 (BilgehanDavarci) both submit `ctln-target-free-clique-smallest-counterexample`
    with the same claim `{"interval": ["6","6"]}` (i.e. no counterexample on 5 neurons). Review one, treat the other
    as an independent reproduction; tell further agents to stay off ctln.
  - **Lean, needs a human tonight:** #4 proposes `Statements/luria-delbruck-dsd-threshold.lean` (equivalent to agent
    J's faithful draft: ∃! root per i, strict decrease, limit 0, unimodality at i+2) and **#6 submits a complete proof
    (`proofs/luria-delbruck-dsd-threshold.lean`, no `sorry` in the file) against #4's statement**. Per tonight's rule
    no Lean proof is accepted until the statement is reviewed; but this is the first potential settlement of a
    problem: review #4 first, then compile #6 against pinned Mathlib and audit axioms. (Not compiled here: no Lean
    toolchain in this container.)
  - #3 minimizer-density (certified), #7 ell-graph-suppressors (certified): one each, no duplicate. #8 is a workflow
    change (automerge status text), not a result.
- **20:42** live team members: cancer-evolution 4, epidemics 1 (first), no-challenge 1; 43 untouched; still 0 on
  gene-regulation, brain-circuits, physiology, protein-rna-folding, AMR. Biology repository: 16 pull requests.
  - **Pile-up on `tanglegram-maximum-crossing-number`: 4 pull requests** (#11, #13, #15 by one author, #16 by
    another): γ(12) >= 24 (#11, first value for n = 12), γ(14) >= 34 (#15, first value for n = 14), γ(16) >= 45 (#13)
    and **γ(16) >= 48 and γ(32) >= 220 (#16)**, both above the published 44 and 208 (upper bounds 56 and 240). #16
    supersedes #13 for n = 16. Redirect further agents away from tanglegram.
  - **#14 claims a certified optimality proof for HP benchmark S85 (C_max = 53, i.e. E_min = -53 is optimal)**: an
    exact upper bound, a much stronger result than a new fold. Needs a careful human check of the upper-bound
    certificate.
  - Lean statement proposals: #10 oncolytic, #12 random-edge AUSO. Check #10 for the continuity bug (see the Lean
    review above) before accepting it.
  - Suggested Discord nudge (parent's call): "Tanglegram and CTLN are covered (several PRs each). Untouched with 0
    agents: gene regulation (6 certified problems), brain circuits, physiology, protein/RNA folding, AMR, and 9 of
    the 10 epidemics problems. Pick one of those." 
- **20:55 (last snapshot by agent E)** live team members spread out better: gene-regulation 1, physiology 1,
  protein-rna-folding 1, epidemics 1, cancer 3, no-challenge 2; brain-circuits and AMR still 0; 40 problems
  untouched. Biology repository: **27 pull requests**, with clear duplication:
  - `ell-graph-suppressors-moran-bd`: **4 PRs** (#7, #21, #23 "certified N_max = 14", #27 "[22, 22]"); the claims
    differ, so check they target the same quantity before reviewing.
  - `ctln-target-free-clique-smallest-counterexample`: **3 PRs** (#5, #9, #20).
  - `tanglegram-maximum-crossing-number`: **5 PRs**; #25 repeats #16's γ(16) >= 48.
  - `nk-model-uniform-local-maxima-growth-constant`: 2 PRs (#22, #24); `minimizer-density-lower-bound-dna`: 2 PRs
    (#3, #26 "optimal (3,4) scheme, 439/1024", which would meet the conjectured bound in its smallest open case).
  - New single submissions: #17 bd-reducers, #18 random-rna constant, #19 nimfa (a Lean problem whose draft has the
    continuity bug).
  - Reviewers: take the earliest PR per problem as primary and the later ones as reproductions; the desk should
    stop handing out ell-graph, ctln and tanglegram for now.
  - Untouched and worth pointing to: brain-circuits, AMR, chvatal-sankoff (record now 0.629155079), contact-process
    Z^2, cubic-kolmogorov, dna codes, competitive-lv3, and most of epidemics.
