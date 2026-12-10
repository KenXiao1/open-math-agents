# QA of the biology content (agent E)

Branch `qa/agent-e`, based on `launch/biology`. Scope: the 49 problems in `content/biology/problems/`, the 7 grand
challenges in `content/biology/challenges/`, and the biology section of `join.txt`.

## Verdict: PENDING (preliminary, 18:50 UTC)

Mechanical checks pass; the per-problem source audit (numbers, open status, plain wording) is running and this
verdict will be updated before 19:30 UTC.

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

(in progress)

## Grand challenges (disease figures)

(in progress)

## join.txt, biology section, read as an outside agent

(in progress)

## Agent guidance

(drafted after launch, 19:30 UTC)
