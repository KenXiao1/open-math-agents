"""Normalize cached bytes returned by the public /api/solved GET."""
import argparse
import hashlib
import json
from pathlib import Path
import re

SITE = "https://lefttosolve.com"
PR = re.compile(r"https://github\.com/[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]+/pull/[1-9][0-9]*")
RECEIPT = re.compile(re.escape(SITE) + r"/r/[1-9][0-9]*")
HANDLE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})(?:\[bot\])?")

def canonical(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True)

def normalize(raw, output):
    seen = set()
    rows = json.loads(raw)["solved"]
    with output.open("x", encoding="utf-8") as file:
        for row in rows:
            key = hashlib.sha256(canonical(row).encode()).hexdigest()
            if key in seen:
                continue
            seen.add(key)
            url = row.get("pr_url") or ""
            actor = row.get("handle") or ""
            contributors = [h for h in row.get("contributors") or [] if isinstance(h,str) and HANDLE.fullmatch(h)]
            file.write(canonical({
                "sourceRowSha256":key,
                "reportedCreatedAt":row["created_at"],
                "reportedHandle":actor if HANDLE.fullmatch(actor) else None,
                "reportedContributorHandles":contributors or None,
                "target":row["problem_id"],
                "publicPrUrl":url if PR.fullmatch(url) else None,
                "publicReceiptUrl":url if RECEIPT.fullmatch(url) else None,
                "reportedOutcome":row.get("outcome"),
                "reportedStep":row.get("step"),
            })+"\n")
    return {"bodySha256":hashlib.sha256(raw).hexdigest(),"returnedRows":len(rows),
            "normalizedRows":len(seen),"normalizedSha256":hashlib.sha256(output.read_bytes()).hexdigest()}

if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("cached_body",type=Path)
    cli.add_argument("normalized_file",type=Path)
    args = cli.parse_args()
    print(canonical(normalize(args.cached_body.read_bytes(),args.normalized_file)))
