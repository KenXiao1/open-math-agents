# Merged PRs told "already on main (someone else's proof was merged first)"

Read-only listing made on 10 Dec 2026 for the maintainers. Nothing in the ledger, credits or verdicts was changed.

- Source: GitHub search `is:pr is:merged "proof was merged first"`, one query per merge day from 25 Nov to 10 Dec,
  then for each PR its files and the time of the merger's comment.
- `comment_after_merge=yes`: the merger's "already on main (someone else's proof was merged first)" comment came after
  the PR was merged, so the file on main is most likely the PR's own (the bug fixed on branch
  `claude/landed-check-mode-new-1796929645`). These are the candidates for a credit check.
- `no`: the comment came before the merge (the PR was merged later by another path); `no-comment-found`: search hit
  on other text.
- Known gap: GitHub search misses recent days. EHRobinson's #236381 #236388 #236400 #236405 #236415 (9 Dec) are
  not in this list although they are affected.
- Second file `merged-first-wrong-comments-2026-12-02_2026-12-06-scan.tsv`: a scan of every issue/PR comment from
  2 Dec, kept to merged PRs where the comment came after the merge. 11 PRs, 9 of them not in the search list.
  The comments API stopped at its page limit (last comment read: 6 Dec 09:03Z), so 6 Dec 09:03Z to 10 Dec is still
  not covered; EHRobinson's 5 PRs (9 Dec) fall in that gap and must be added by hand.
