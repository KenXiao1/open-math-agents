#!/usr/bin/env python3
"""Rebuild the team review's genuine public history from its pinned archive."""

import argparse
from collections import defaultdict
import gzip
import hashlib
import json
from pathlib import Path
import runpy
import shutil
import sqlite3
import tarfile
import tempfile


HERE = Path(__file__).resolve().parent
PIPELINE = HERE.parent / "public-reconstruction"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def packet(path):
    return json.loads(path.read_text(encoding="utf-8"))


def extract_capture(destination, manifest):
    archive = HERE / "history-inputs.tar.gz"
    require(digest(archive) == manifest["archiveSha256"], "Public capture archive digest mismatch")
    expected = manifest["sourceDigests"] | manifest["extensionSourceDigests"]
    with tarfile.open(archive, "r|gz") as packed:
        for item in packed:
            require(item.isfile() and item.name in expected, f"Unexpected archive entry {item.name}")
            path = destination / item.name
            path.parent.mkdir(parents=True, exist_ok=True)
            with packed.extractfile(item) as source, path.open("xb") as output:
                shutil.copyfileobj(source, output)
            require(digest(path) == expected.pop(item.name), f"Public capture digest mismatch {item.name}")
    require(not expected, "The archive is missing pinned public capture files")


def verify_extension(directory, manifest):
    extension = directory / "ledger-incremental-check"
    upstream = packet(directory / "ledger-checkpoint.json")
    checkpoint = packet(extension / "ledger-checkpoint.json")
    parent = checkpoint["parent"]
    require(parent["checkpoint_sha256"] == digest(directory / "ledger-checkpoint.json")
            and parent["receipts_sha256"] == upstream["receipts_sha256"]
            and parent["verified_through"] == upstream["verified_through"],
            "Receipt extension parent mismatch")

    page, = checkpoint["pages"]
    body = gzip.decompress((extension / page["file"]).read_bytes())
    require(len(body) == page["bytes"] and hashlib.sha256(body).hexdigest() == page["sha256"],
            "Receipt extension body digest mismatch")
    captured = json.loads(body)
    head = captured["head"]
    rows = captured["receipts"]
    summary = manifest["receiptExtension"]
    require(head == checkpoint["verified_through"] == page["head"]
            and head == {key: summary[key] for key in ("seq", "hash", "receivedAt")}
            and len(rows) == page["row_count"] == summary["count"] == checkpoint["receipt_delta_count"]
            and page["observed_at"] == summary["observedAt"]
            and checkpoint["verified_at"] == summary["verifiedAt"], "Receipt extension checkpoint mismatch")

    previous = parent["verified_through"]
    delta = hashlib.sha256()
    with (directory / "ledger-receipts.jsonl").open("rb") as prefix:
        full = hashlib.file_digest(prefix, "sha256")
    fields = ("receivedAt", "handle", "path", "gitBlob", "sha256", "submission", "sigDigest", "prevHash")
    for row in rows:
        scheme, sequence, *values = row["line"].split(" ")
        entry_hash = hashlib.sha256(row["line"].encode()).hexdigest()
        require(scheme == "r1" and str(row["seq"]) == sequence and len(values) == len(fields)
                and row["seq"] == previous["seq"] + 1 and values[-1] == previous["hash"]
                and row["entryHash"] == entry_hash, f"Invalid extension receipt {row['seq']}")
        projected = {"seq": row["seq"], **dict(zip(fields, values)), "entryHash": entry_hash,
                     "line": row["line"], "observed_at": page["observed_at"],
                     "source_url": page["url"], "source_sha256": page["sha256"]}
        exact = (json.dumps(projected, separators=(",", ":"), ensure_ascii=False) + "\n").encode()
        delta.update(exact)
        full.update(exact)
        previous = {"seq": row["seq"], "hash": entry_hash, "receivedAt": values[0]}
    require(previous == head and delta.hexdigest() == checkpoint["receipt_delta_sha256"]
            and full.hexdigest() == checkpoint["receipts_sha256"], "Receipt delta does not reach the pinned head")


def verify_git(directory, jsonl):
    replay_type = runpy.run_path(str(PIPELINE / "git-history.py"))["TreeReplay"]
    checkpoint = packet(directory / "git-checkpoint.json")
    trees = {"opening": {}, "cutoff": {}}
    for row in jsonl(directory / "git-frontier.jsonl"):
        trees[row["checkpoint"]][row["path"]] = (row["mode"], row["object"])
    state = trees["opening"].copy()
    replay = replay_type(state)
    require(replay.change({}) == checkpoint["opening"]["tree"], "Opening Git tree hash mismatch")
    members = defaultdict(list)
    for row in jsonl(directory / "git-members.jsonl"):
        members[row["commit"]].append(row)
    previous = checkpoint["opening"]["commit"]
    for commit in jsonl(directory / "git-commits.jsonl"):
        require(commit["firstParent"] == previous, "Git first-parent gap")
        changes = {}
        for row in members.pop(commit["commit"], []):
            path = row["path"]
            before = (row["beforeMode"], row["beforeObject"]) if row["beforeObject"] else None
            after = (row["afterMode"], row["afterObject"]) if row["afterObject"] else None
            require(state.get(path) == before and path not in changes, f"Git preimage mismatch for {path}")
            changes[path] = after
            if after is None:
                del state[path]
            else:
                state[path] = after
        require(len(changes) == commit["memberCount"] and replay.change(changes) == commit["tree"],
                f"Replayed Git tree hash mismatch at {commit['commit']}")
        previous = commit["commit"]
    require(not members and previous == checkpoint["cutoff"]["commit"] and state == trees["cutoff"],
            "Git first-parent replay does not reach the pinned cutoff")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Path for the generated SQLite database")
    output = parser.parse_args().output.absolute()
    manifest = packet(HERE / "SNAPSHOT.json")
    index = runpy.run_path(str(PIPELINE / "index.py"))
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="lts-public-history-", dir=output.parent) as scratch:
        directory = Path(scratch)
        extract_capture(directory, manifest)
        verify_extension(directory, manifest)
        verify_git(directory, index["jsonl"])
        database = directory / "public-history.sqlite"
        rebuilt = index["build"](directory, database)
        for key in ("revision", "receiptCut", "gitCut", "counts", "sourceDigests"):
            require(rebuilt[key] == manifest[key], f"Rebuilt history differs on {key}")
        with sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True) as db:
            require(db.execute("pragma quick_check").fetchall() == [("ok",)], "SQLite integrity check failed")
        sha = digest(database)
        database.replace(output)
    print(json.dumps({"database": str(output), "sha256": sha, "revision": rebuilt["revision"],
                      "referenceBytesMatch": sha == manifest["referenceSqliteSha256"],
                      "counts": rebuilt["counts"], "receiptExtension": manifest["receiptExtension"]}))


if __name__ == "__main__":
    main()
