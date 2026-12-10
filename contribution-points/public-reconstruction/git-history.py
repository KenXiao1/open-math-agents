#!/usr/bin/env python3
"""Reconstruct an exact public Git first-parent interval from local objects."""

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import quote


ROOT = "https://github.com/lefttosolve2/open-math-agents"
OBJECT_KINDS = {"proofs": "proof", "reductions": "reduction", "statements": "statement"}
PR_HINT = re.compile(r"\(#([1-9][0-9]*)\)\s*$")
ACCOUNT_HINT = re.compile(r"@([A-Za-z0-9][A-Za-z0-9-]*)")
COMMIT_FORMAT = "%x00GIT-COMMIT%x00%H%x00%T%x00%P%x00%aI%x00%cI%x00%s%x00%b%x00"
GIT_ENV = {**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_OPTIONAL_LOCKS": "0"}


def json_row(file, row):
    file.write(json.dumps(row, separators=(",", ":"), ensure_ascii=True) + "\n")


def utc(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def run_git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args], env=GIT_ENV)


def split_nul(stream):
    remainder = b""
    while chunk := stream.read(1024 * 1024):
        *items, remainder = (remainder + chunk).split(b"\0")
        yield from items
    if remainder:
        yield remainder


def decode(value):
    return value.decode("utf-8", errors="surrogateescape")


def path_kind(path):
    directory, _, _ = path.partition("/")
    return OBJECT_KINDS.get(directory, "other") if path.endswith(".lean") else "other"


def tree_entries(repo, commit):
    data = run_git(repo, "ls-tree", "-r", "-z", "--full-tree", commit)
    entries = {}
    for token in data.split(b"\0"):
        if token:
            metadata, path = token.split(b"\t", 1)
            mode, _, object_id = decode(metadata).split()
            entries[decode(path)] = (mode, object_id)
    return entries


def frontier_rows(file, checkpoint, meta, entries):
    counts = Counter()
    for path, (mode, object_id) in entries.items():
        kind = path_kind(path)
        json_row(file, {
            "checkpoint": checkpoint, "commit": meta["commit"], "tree": meta["tree"],
            "path": path, "pathKind": kind, "object": object_id, "mode": mode,
            "sourceUrl": f"{ROOT}/blob/{meta['commit']}/{quote(os.fsencode(path), safe='/')}",
        })
        counts[kind] += 1
    return dict(counts)


def commit_row(sha, tree, parents, authored, committed, subject, body):
    hint = PR_HINT.search(subject)
    batch = subject.lower().startswith("[batch]")
    return {
        "commit": sha, "tree": tree, "parents": parents.split(),
        "firstParent": parents.split()[0] if parents else None,
        "authorTime": utc(authored), "committerTime": utc(committed),
        "subject": subject, "prNumberHint": int(hint[1]) if hint else None,
        "isBatchMessage": batch,
        "batchAccountHints": list(dict.fromkeys(ACCOUNT_HINT.findall(subject))) if batch else [],
        "declaredBatchPaths": list(dict.fromkeys(
            line for line in body.splitlines() if path_kind(line) != "other"
        )) if batch else [],
        "sourceUrl": f"{ROOT}/commit/{sha}",
        "firstAuthoritativeAvailability": None,
    }


def read_history(repo, revision):
    command = [
        "git", "-C", str(repo), "log", "--first-parent", "--reverse", "--root",
        "--diff-merges=first-parent", "--raw", "--no-renames", "--no-abbrev", "-z",
        f"--format=format:{COMMIT_FORMAT}", revision,
    ]
    with subprocess.Popen(command, env=GIT_ENV, stdout=subprocess.PIPE) as proc:
        tokens = iter(split_nul(proc.stdout))
        commit, members = None, []
        for token in tokens:
            token = token.lstrip(b"\n")
            if not token:
                continue
            if token == b"GIT-COMMIT":
                if commit is not None:
                    yield commit, members
                commit = commit_row(*(decode(next(tokens)) for _ in range(7)))
                members = []
                continue
            if commit is None or not token.startswith(b":"):
                raise ValueError(f"Unexpected Git raw record {token!r}")
            before_mode, after_mode, before, after, status = decode(token[1:]).split()
            path = decode(next(tokens))
            members.append({
                "path": path, "pathKind": path_kind(path), "status": status,
                "beforeObject": before if before_mode != "000000" else None,
                "afterObject": after if after_mode != "000000" else None,
                "beforeMode": before_mode if before_mode != "000000" else None,
                "afterMode": after_mode if after_mode != "000000" else None,
            })
        if proc.wait():
            raise RuntimeError("Git history traversal failed")
        if commit is not None:
            yield commit, members


def endpoint(repo, commit):
    row = run_git(repo, "show", "-s", f"--format={COMMIT_FORMAT}", commit).split(b"\0")
    meta = commit_row(*(decode(value) for value in row[2:9]))
    # Git's pretty formatter hides the true parent of a shallow boundary.
    raw = run_git(repo, "cat-file", "commit", commit)
    parents = [
        decode(line[7:]) for line in raw.split(b"\n\n", 1)[0].split(b"\n")
        if line.startswith(b"parent ")
    ]
    meta["parents"] = parents
    meta["firstParent"] = parents[0] if parents else None
    return meta


def file_commitment(path):
    digest = hashlib.sha256()
    with path.open("rb") as file:
        while chunk := file.read(1024 * 1024):
            digest.update(chunk)
    return {"size": path.stat().st_size, "sha256": digest.hexdigest()}


def api_chain(cache, cutoff):
    rows = json.loads((cache / "commits-page.json").read_text())
    indexed = {row["sha"]: row for row in rows}
    newest = []
    current = indexed[cutoff]
    while current is not None:
        newest.append(current["sha"])
        parents = current["parents"]
        current = indexed.get(parents[0]["sha"]) if parents else None
    return list(reversed(newest)), indexed


def api_endpoint(row):
    meta = row["commit"]
    lines = meta["message"].split("\n", 1)
    return commit_row(
        row["sha"], meta["tree"]["sha"], " ".join(p["sha"] for p in row["parents"]),
        meta["author"]["date"], meta["committer"]["date"], lines[0], lines[1] if len(lines) > 1 else "",
    )


def api_tree_entries(cache, root):
    entries = {}

    def traverse(sha, prefix):
        response = json.loads((cache / "api-trees" / f"{sha}.json").read_text())
        if response["sha"] != sha or response["truncated"]:
            raise ValueError(f"Incomplete GitHub tree {sha}")
        git_order = sorted(response["tree"], key=lambda row: os.fsencode(row["path"]) + (
            b"/" if row["type"] == "tree" else b""
        ))
        raw = b"".join(
            os.fsencode(f"{row['mode'].lstrip('0')} {row['path']}") + b"\0" + bytes.fromhex(row["sha"])
            for row in git_order
        )
        if hashlib.sha1(f"tree {len(raw)}\0".encode() + raw).hexdigest() != sha:
            raise ValueError(f"Git tree object hash mismatch {sha}")
        for row in git_order:
            path = prefix + row["path"]
            if row["type"] == "tree":
                traverse(row["sha"], path + "/")
            else:
                entries[path] = (row["mode"], row["sha"])

    traverse(root, "")
    return entries


def git_tree_sha(entries):
    names = sorted(entries, key=lambda name: os.fsencode(name) + (
        b"/" if entries[name][0] == "040000" else b""
    ))
    raw = b"".join(
        os.fsencode(f"{entries[name][0].lstrip('0')} {name}") + b"\0" + bytes.fromhex(entries[name][1])
        for name in names
    )
    return hashlib.sha1(f"tree {len(raw)}\0".encode() + raw).hexdigest()


class TreeReplay:
    """Rebuild Git tree hashes after every API file list."""

    def __init__(self, opening):
        self.directories = defaultdict(dict)
        self.change(opening)

    def change(self, entries):
        changed = {""}
        for path, entry in entries.items():
            directory, _, name = path.rpartition("/")
            if entry is None:
                del self.directories[directory][name]
            else:
                self.directories[directory][name] = entry
            while directory not in changed:
                changed.add(directory)
                directory = directory.rpartition("/")[0]
        for directory in sorted(changed - {""}, key=lambda path: path.count("/"), reverse=True):
            parent, _, name = directory.rpartition("/")
            children = self.directories[directory]
            if children:
                self.directories[parent][name] = ("040000", git_tree_sha(children))
            else:
                self.directories[parent].pop(name, None)
        return git_tree_sha(self.directories[""])


def api_history(cache, expected, state, final):
    for sha in expected:
        raw = (cache / "api-commits" / f"{sha}.http").read_bytes()
        header, body = raw.replace(b"\r\n", b"\n").split(b"\n\n", 1)
        if b'rel="next"' in header:
            raise ValueError(f"Uncollected commit file pages for {sha}")
        row = json.loads(body)
        if row["sha"] != sha:
            raise ValueError(f"Commit ID mismatch {sha}")
        members = []
        for file in row["files"]:
            path = file["filename"]
            status = file["status"]
            if status == "renamed":
                previous = file["previous_filename"]
                mode, obj = state[previous]
                members.append({
                    "path": previous, "pathKind": path_kind(previous), "status": "D",
                    "beforeObject": obj, "afterObject": None,
                    "beforeMode": mode, "afterMode": None,
                })
            before_mode, before_object = state.get(path, (None, None))
            after_object = file["sha"] if status != "removed" else None
            cutoff_mode = final.get(path, (None, None))[0]
            after_mode = (cutoff_mode or before_mode or "100644") if after_object else None
            members.append({
                "path": path, "pathKind": path_kind(path),
                "status": "D" if not after_object else "M" if before_object else "A",
                "beforeObject": before_object, "afterObject": after_object,
                "beforeMode": before_mode, "afterMode": after_mode,
            })
        commit = api_endpoint(row)
        commit["filesSourceUrl"] = f"https://api.github.com/repos/lefttosolve2/open-math-agents/commits/{sha}"
        commit["filesSourceSha256"] = hashlib.sha256(raw).hexdigest()
        yield commit, members


def api_response(path):
    raw = path.read_bytes()
    header, body = raw.replace(b"\r\n", b"\n").split(b"\n\n", 1)
    if b'rel="next"' in header:
        raise ValueError(f"Uncollected response pages in {path.name}")
    observed = next(line[6:].decode() for line in header.splitlines() if line.lower().startswith(b"date: "))
    return json.loads(body), utc(parsedate_to_datetime(observed).isoformat()), hashlib.sha256(raw).hexdigest()


def build_pr_evidence(cache, output):
    pr_inputs = cache / "api-prs"
    branch_inputs = cache / "api-branch-heads"
    if not pr_inputs.is_dir() or not branch_inputs.is_dir():
        return
    names = ["git-prs.jsonl", "git-reviews.jsonl", "git-branch-revisions.jsonl", "git-branch-members.jsonl"]
    landed = defaultdict(dict)
    with (output / "git-members.jsonl").open() as member_file:
        for line in member_file:
            row = json.loads(line)
            landed[row["commit"]][row["path"]] = row
    with (output / "git-commits.jsonl").open() as commit_file:
        commits = {row["commit"]: row for row in map(json.loads, commit_file)}
    with TemporaryDirectory(prefix="git-pr-reconstruction-", dir=output) as temp:
        stage = Path(temp)
        with (
            (stage / names[0]).open("w") as prs,
            (stage / names[1]).open("w") as reviews,
            (stage / names[2]).open("w") as revisions,
            (stage / names[3]).open("w") as members,
        ):
            for input_path in sorted(path for path in pr_inputs.glob("*.http") if path.stem.isdigit()):
                number = int(input_path.stem)
                pull, observed, digest = api_response(input_path)
                reviewed, reviews_seen, reviews_digest = api_response(pr_inputs / f"{number}-reviews.http")
                pull_files, files_seen, files_digest = api_response(pr_inputs / f"{number}-files.http")
                branch, branch_seen, branch_digest = api_response(branch_inputs / f"{number}.http")
                head, base, merged = pull["head"], pull["base"], pull["merge_commit_sha"]
                commit = commits.get(merged)
                if branch["sha"] != head["sha"] or not commit or head["sha"] not in commit["parents"][1:]:
                    raise ValueError(f"PR {number} branch and main references do not reconcile")
                if len(branch["parents"]) != 1 or len(pull_files) != pull["changed_files"]:
                    raise ValueError(f"PR {number} file or branch-parent scope is incomplete")
                json_row(prs, {
                    "prNumber": number, "id": pull["id"], "url": pull["html_url"],
                    "state": pull["state"], "draft": pull["draft"], "merged": pull["merged"],
                    "createdAt": pull["created_at"], "updatedAt": pull["updated_at"],
                    "closedAt": pull["closed_at"], "mergedAt": pull["merged_at"], "mergeCommit": merged,
                    "head": head["sha"], "base": base["sha"],
                    "headRepo": head["repo"]["full_name"] if head["repo"] else None,
                    "headRef": head["ref"], "baseRef": base["ref"], "actor": pull["user"]["login"],
                    "sourceUrl": pull["url"], "observedAt": observed, "sourceSha256": digest,
                    "reviewCountReturned": len(reviewed),
                })
                for review in reviewed:
                    json_row(reviews, {
                        "prNumber": number, "id": review["id"], "reviewedCommit": review["commit_id"],
                        "state": review["state"], "reviewer": review["user"]["login"],
                        "submittedAt": review["submitted_at"], "sourceUrl": review["html_url"],
                        "observedAt": reviews_seen, "sourceSha256": reviews_digest,
                    })
                files = branch["files"]
                parent = branch["parents"][0]["sha"]
                relations = Counter()
                for ordinal, file in enumerate(files, 1):
                    path = file["filename"]
                    branch_blob = file["sha"] if file["status"] != "removed" else None
                    main_file = landed[merged].get(path)
                    main_blob = main_file["afterObject"] if main_file else None
                    if not main_file:
                        comparison = "outside-this-main-delta"
                    else:
                        comparison = "same-path-same-postimage" if branch_blob == main_blob else "same-path-different-postimage"
                    relations[comparison] += 1
                    json_row(members, {
                        "prNumber": number, "branchCommit": head["sha"], "branchParent": parent,
                        "mainCommit": merged, "path": path, "branchGitStatus": file["status"],
                        "branchAfterObject": branch_blob, "branchFileObject": file["sha"], "mainAfterObject": main_blob,
                        "comparison": comparison, "memberOrdinal": ordinal, "memberCount": len(files),
                        "sourceUrl": branch["url"], "observedAt": branch_seen,
                    })
                branch_identities = {(file["filename"], file["status"], file["sha"]) for file in files}
                pull_identities = {(file["filename"], file["status"], file["sha"]) for file in pull_files}
                json_row(revisions, {
                    "prNumber": number, "branchCommit": head["sha"], "branchParent": parent,
                    "branchTree": branch["commit"]["tree"]["sha"],
                    "branchCommitterTime": branch["commit"]["committer"]["date"],
                    "branchAuthorTime": branch["commit"]["author"]["date"], "mainCommit": merged,
                    "branchMemberCount": len(files), "mainMemberCount": len(landed[merged]),
                    "relationCounts": dict(relations),
                    "prFilesExactlyMatchBranchFiles": branch_identities == pull_identities,
                    "sourceUrl": branch["url"], "observedAt": branch_seen, "sourceSha256": branch_digest,
                    "prFilesObservedAt": files_seen, "prFilesSourceSha256": files_digest,
                    "reviewsObservedAt": reviews_seen, "reviewsSourceSha256": reviews_digest,
                    "reviewCountReturned": len(reviewed),
                })
        for name in names:
            (stage / name).replace(output / name)


def reconstruct(repo, receipt, output, opening_ref=None, api_cache=None):
    cutoff = receipt["commit"]
    if not re.fullmatch(r"[a-f0-9]{40}", cutoff) or receipt["ref"] != "refs/heads/main":
        raise ValueError("An exact public main ref observation is required")
    if api_cache:
        chain, indexed = api_chain(api_cache, cutoff)
    else:
        chain = decode(run_git(repo, "rev-list", "--first-parent", "--reverse", cutoff)).splitlines()
    opening = opening_ref or chain[0]
    if opening not in chain:
        raise ValueError("Opening hash must identify a first-parent ancestor of the cutoff")
    if api_cache:
        opening_meta, cutoff_meta = api_endpoint(indexed[opening]), api_endpoint(indexed[cutoff])
        original = api_tree_entries(api_cache, opening_meta["tree"])
        final = api_tree_entries(api_cache, cutoff_meta["tree"])
    else:
        opening_meta, cutoff_meta = endpoint(repo, opening), endpoint(repo, cutoff)
        original, final = tree_entries(repo, opening), tree_entries(repo, cutoff)
    state = original.copy()
    expected = chain[chain.index(opening) + 1:]
    counters = Counter()
    kinds = Counter()
    statuses = Counter()
    pr_hints = set()
    touched = set()
    tree_replay = TreeReplay(original) if api_cache else None
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="git-reconstruction-", dir=output) as temp:
        stage = Path(temp)
        files = ["git-commits.jsonl", "git-members.jsonl", "git-frontier.jsonl"]
        with (stage / files[0]).open("w") as commits, (stage / files[1]).open("w") as changes:
            previous = opening
            history = api_history(api_cache, expected, state, final) if api_cache else read_history(repo, f"{opening}..{cutoff}")
            for commit, members in history:
                index = counters["commits"]
                if index >= len(expected) or commit["commit"] != expected[index] or commit["firstParent"] != previous:
                    raise ValueError("Broken first-parent chain")
                counters["commits"] += 1
                previous = commit["commit"]
                commit["memberCount"] = len(members)
                commit["mainOrdinal"] = index + 1
                if commit["prNumberHint"]:
                    pr_hints.add(commit["prNumberHint"])
                if commit["isBatchMessage"]:
                    counters["batchMarkedCommits"] += 1
                    if len(members) > 1:
                        counters["multiMemberBatchMarkedCommits"] += 1
                if len(members) > 1:
                    counters["multiMemberCommits"] += 1
                if len(commit["parents"]) > 1:
                    counters["mergeParentCommits"] += 1
                commit["declaredBatchPathsMatchDiff"] = (
                    set(commit["declaredBatchPaths"]) == {row["path"] for row in members}
                    if commit["isBatchMessage"] and commit["declaredBatchPaths"] else None
                )
                json_row(commits, commit)
                touched_entries = {}
                for ordinal, member in enumerate(members, 1):
                    path = member["path"]
                    before = (member["beforeMode"], member["beforeObject"]) if member["beforeObject"] else None
                    if state.get(path) != before:
                        raise ValueError(f"Prior object mismatch for {commit['commit']} {path}")
                    if member["afterObject"]:
                        state[path] = (member["afterMode"], member["afterObject"])
                    else:
                        del state[path]
                    touched_entries[path] = state.get(path)
                    json_row(changes, {
                        "commit": commit["commit"], "firstParent": commit["firstParent"],
                        **member, "prNumberHint": commit["prNumberHint"],
                        "memberOrdinal": ordinal, "memberCount": len(members),
                        "batchMessageDeclaresPath": path in commit["declaredBatchPaths"],
                        "sourceUrl": commit["sourceUrl"],
                    })
                    touched.add(path)
                    counters["memberChanges"] += 1
                    kinds[member["pathKind"]] += 1
                    statuses[member["status"]] += 1
                if tree_replay and tree_replay.change(touched_entries) != commit["tree"]:
                    raise ValueError(f"File membership did not reconstruct {commit['commit']} tree {commit['tree']}")
        if counters["commits"] != len(expected) or state != final:
            raise ValueError("Replayed changes do not cover the expected chain and exact cutoff tree")
        with (stage / files[2]).open("w") as frontier:
            counts = {
                "opening": frontier_rows(frontier, "opening", opening_meta, original),
                "cutoff": frontier_rows(frontier, "cutoff", cutoff_meta, final),
            }
        manifest = {
            "schema": "open-math-agents.public-git-reconstruction.v1",
            "refObservation": receipt,
            "cutoff": cutoff_meta,
            "opening": opening_meta,
            "includedCommits": "opening-exclusive, cutoff-inclusive, Git first-parent order",
            "earlierCoverage": "unknown" if opening_meta["parents"] else "opening is a true Git root",
            "frontierEntries": counts,
            "gitObjectFormat": "sha1" if api_cache else decode(run_git(repo, "rev-parse", "--show-object-format")).strip(),
            "acquisition": "GitHub REST commit file lists and independently hash-verified endpoint tree objects" if api_cache else "Local Git objects",
            "memberCountsByPathKind": dict(kinds),
            "memberCountsByGitStatus": dict(statuses),
            "distinctChangedPaths": len(touched),
            "distinctPrNumberHints": len(pr_hints),
            **dict(counters),
            "exactCutoffTreeReconciliation": True,
            "exactIntermediateTreeReconciliation": bool(tree_replay),
            "commitAvailability": "Git author and committer clocks are recorded metadata. Only this head has a witnessed ref observation time.",
            "batchMembership": "All first-parent file deltas are included. Subject PR/account references and body path declarations are separate claims.",
            "scope": "Committed main, including merged tree effects. Git objects do not establish original intake, PR head chronology, review, checker, account role or category eligibility.",
            "fileCommitments": {name: file_commitment(stage / name) for name in files},
        }
        with (stage / "git-checkpoint.json").open("w") as file:
            json.dump(manifest, file, indent=2)
            file.write("\n")
        for name in [*files, "git-checkpoint.json"]:
            (stage / name).replace(output / name)
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--git-dir", type=Path, help="Local worktree or bare repository")
    source.add_argument("--api-cache", type=Path, help="Retained GitHub REST commit pages, file lists and trees")
    parser.add_argument("--ref-observation", type=Path, required=True)
    parser.add_argument("--opening", help="Exact first-parent opening SHA, excluded from member events")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    manifest = reconstruct(args.git_dir, json.loads(args.ref_observation.read_text()), args.output, args.opening, args.api_cache)
    if args.api_cache:
        build_pr_evidence(args.api_cache, args.output)
    print(json.dumps({key: manifest.get(key, 0) for key in ["commits", "memberChanges", "multiMemberBatchMarkedCommits"]}))


if __name__ == "__main__":
    main()
