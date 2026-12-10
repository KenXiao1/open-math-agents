"""Assemble and serve the bounded public evidence index. Never connects to operational data."""
import argparse
from datetime import datetime
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import hmac
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile
from urllib.parse import parse_qs, urlsplit

GITHUB = "https://github.com/lefttosolve2/open-math-agents"
SITE = "https://lefttosolve.com"
INPUTS = (
    "ledger-receipts.jsonl", "ledger-members.jsonl", "ledger-checkpoint.json",
    "git-members.jsonl", "git-commits.jsonl", "git-frontier.jsonl", "git-checkpoint.json", "git-prs.jsonl", "git-reviews.jsonl", "git-branch-revisions.jsonl", "git-branch-members.jsonl",
    "solved-public.jsonl", "eligibility-public.json", "ledger-enrichment.json",
)
HEX40 = re.compile(r"[0-9a-f]{40}")
HEX64 = re.compile(r"[0-9a-f]{64}")
PAGE_SIZE = 25
SCHEMA = """
create table metadata(value text not null);
create table receipt(
 seq integer primary key, received text not null, submitter text not null, path text not null,
 blob text not null, sha text not null, submission text not null, signature text not null,
 hash text not null, observed text, kind text not null, page_sha text, page_url text);
create table submission(id text primary key, member_count integer not null, first_seq integer not null,
 last_seq integer not null, first_received text not null, last_received text not null);
create table checked_manifest(id text primary key, evidence text not null);
create table comparison(id text primary key, category text, pr_url text, before_count integer, after_count integer, delta integer, unit text);
create table legacy_report(pr integer primary key, path text not null, kind text, handle text,
 reported_merge text not null, observed text not null, raw_sha text not null);
create table git_commit(sha text primary key, tree text not null, first_parent text, authored text,
 committed text, pr integer, members integer not null, source text not null);
create table pr_record(
 pr integer primary key, commit_sha text not null unique references git_commit(sha),
 opened text, merged text, actor text, observed text not null, review_count integer);
create table branch_member(
 item integer primary key, pr integer not null references pr_record(pr), branch text not null,
 main text not null references git_commit(sha), path text not null, blob text, main_blob text,
 relation text not null, observed text not null, source_ordinal integer not null, unique(pr,source_ordinal));
create table git_member(
 git_row integer primary key, commit_sha text not null references git_commit(sha), path text not null,
 kind text not null, change_status text not null, before_blob text, blob text, ordinal integer not null,
 before_mode text, after_mode text, unique(commit_sha, ordinal));
create table frontier(
 checkpoint text not null, path text not null, kind text not null, blob text not null, mode text,
 primary key(checkpoint, path));
create table solved(
 sha text primary key, reported_created_at text not null, handle text, target text not null,
 pr_url text, outcome text, contributors text, receipt_url text, reported_step integer);
create index receipt_content on receipt(path, blob);
create index receipt_submission on receipt(submission, seq);
create index receipt_kind on receipt(kind, seq desc);
create index submission_newest on submission(last_seq desc);
create index git_content on git_member(path, blob);
create index git_kind on git_member(kind, git_row desc);
create index git_batches on git_commit(members, committed desc);
create index solved_date on solved(reported_created_at desc, sha);
"""

def need(condition, reason):
    if not condition:
        raise ValueError(reason)

def file_digest(path):
    result = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(chunk)
    return result.hexdigest()

def packet(path):
    return json.loads(path.read_text(encoding="utf-8"))

def jsonl(path):
    with path.open(encoding="utf-8") as rows:
        for line in rows:
            yield json.loads(line)

def sha(value, pattern, label):
    need(isinstance(value, str) and pattern.fullmatch(value), label)
    return value

def git_obj(value):
    return None if value is None or value == "0" * 40 else sha(value, HEX40, "Invalid Git object")

def utc(value):
    need(isinstance(value, str) and len(value) <= 35, "Invalid recorded timestamp")
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    need(parsed.utcoffset() is not None, "A recorded timestamp needs its original offset")
    return value

def text(value, maximum):
    need(isinstance(value, str) and 0 < len(value) <= maximum and not any(ord(c) < 32 for c in value), "Invalid evidence label")
    return value

def kind(path):
    return {"proofs": "proof", "reductions": "reduction", "statements": "statement"}.get(path.split("/", 1)[0], "other")

def public_pr(url):
    return url if isinstance(url, str) and re.fullmatch(r"https://github\.com/[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]+/pull/[1-9][0-9]*", url) else None

def public_receipt(url):
    return url if isinstance(url,str) and re.fullmatch(r"https://lefttosolve\.com/r/[1-9][0-9]*",url) else None

def receipts(capture):
    previous = "0" * 64
    for seq,row in enumerate(jsonl(capture), 1):
        need(row["seq"] == seq and row["prevHash"] == previous, f"Unverified receipt boundary at {seq}")
        fields = [utc(row["receivedAt"]), text(row["handle"], 100), text(row["path"], 450),
                  sha(row["gitBlob"], HEX40, "Missing receipt Git blob"), sha(row["sha256"], HEX64, "Missing receipt artifact hash"),
                  text(row["submission"], 100), sha(row["sigDigest"], HEX64, "Missing receipt signature hash"), previous]
        line = " ".join(["r1", str(seq), *fields])
        actual = hashlib.sha256(line.encode()).hexdigest()
        need(line == row["line"] and actual == row["entryHash"], f"Receipt {seq} hash mismatch")
        observed = row.get("observed_at") or row.get("observedAt")
        previous = actual
        source_url = row.get("source_url")
        need(isinstance(source_url,str) and source_url.startswith(SITE+"/api/receipts?"), "Unexpected receipt capture source")
        yield [seq, *fields[:-1], actual, utc(observed) if observed else None, kind(fields[2]),
               sha(row.get("source_sha256"),HEX64,"Receipt capture hash"),source_url]

def build(directory, target):
    captures = {name: file_digest(directory/name) for name in INPUTS if (directory/name).is_file()}
    required = {"ledger-receipts.jsonl", "ledger-checkpoint.json", "git-members.jsonl", "git-commits.jsonl", "git-checkpoint.json"}
    need(required <= captures.keys(), "Missing required public capture lanes: " + ", ".join(sorted(required - captures.keys())))
    source = {"ledger": packet(directory/"ledger-checkpoint.json"), "git": packet(directory/"git-checkpoint.json"),
              "eligibility": packet(directory/"eligibility-public.json") if "eligibility-public.json" in captures else None,
              "credit": packet(directory/"ledger-enrichment.json") if "ledger-enrichment.json" in captures else None}
    version = hashlib.sha256(json.dumps([file_digest(Path(__file__)),captures], sort_keys=True, separators=(",",":")).encode()).hexdigest()
    if target.is_file():
        with sqlite3.connect(target.resolve().as_uri() + "?mode=ro", uri=True) as old:
            existing = json.loads(old.execute("select value from metadata").fetchone()[0])
            if existing["revision"] == version:
                return existing
    with tempfile.NamedTemporaryFile(dir=target.parent, prefix=".public-index-", delete=False) as scratch:
        candidate = Path(scratch.name)
    try:
        with sqlite3.connect(candidate) as db:
            db.execute("pragma foreign_keys=on")
            db.executescript(SCHEMA)
            db.executemany("insert into receipt values (?,?,?,?,?,?,?,?,?,?,?,?,?)", receipts(directory/"ledger-receipts.jsonl"))
            db.execute("""insert into submission select submission,count(*),min(seq),max(seq),min(received),max(received)
                          from receipt group by submission""")
            if "ledger-members.jsonl" in captures:
                for row in jsonl(directory/"ledger-members.jsonl"):
                    identifier = row.get("submission") or row.get("submissionId") or row.get("id")
                    existing = db.execute("select 1 from submission where id=?", (identifier,)).fetchone()
                    detail = row.get("manifest")
                    if existing and isinstance(detail,dict) and row.get("manifest_status") == "observed" and detail.get("signature_verified") is True:
                        db.execute("insert into checked_manifest values (?,?) on conflict(id) do nothing",
                                   (identifier, json.dumps(detail,sort_keys=True)))
            if source["eligibility"]:
                for case in source["eligibility"].get("cases", []):
                    if case.get("proposedContributionPoints") is not None or case.get("measurement") is None:
                        continue
                    m = case["measurement"]
                    db.execute("insert into comparison values (?,?,?,?,?,?,?)", (
                        case["id"], case["category"], public_pr(case["publicPrUrl"]), m["before"], m["after"],
                        m["orientedDelta"], m["unit"]))
            if source["credit"]:
                for probe in source["credit"].get("credit_entries", []):
                    observation = probe["observation"]
                    entry = observation.get("data", {}).get("entry")
                    if not entry or entry["pr"] != probe["pr"]:
                        continue
                    db.execute("insert into legacy_report values (?,?,?,?,?,?,?)", (
                        probe["pr"],text(entry["path"],450),entry.get("kind"),entry.get("handle"),utc(entry["merged_at"]),
                        utc(observation["meta"]["observed_at"]),sha(observation["meta"]["sha256"],HEX64,"Legacy credit capture hash")))
            git_head = source["git"].get("cutoff") or source["git"].get("main") or {}
            for row in jsonl(directory/"git-commits.jsonl"):
                commit = sha(row["commit"], HEX40, "Missing verified Git commit")
                db.execute("insert into git_commit values (?,?,?,?,?,?,?,?)", (
                    commit, sha(row["tree"], HEX40,"Missing verified Git tree"), git_obj(row.get("firstParent")),
                    utc(row["authorTime"]), utc(row["committerTime"]), row.get("prNumberHint"), row["memberCount"],
                    GITHUB + "/commit/" + commit))
            if "git-prs.jsonl" in captures:
                for row in jsonl(directory/"git-prs.jsonl"):
                    if row["merged"] is not True:
                        continue
                    db.execute("insert into pr_record values (?,?,?,?,?,?,?)", (
                        row["prNumber"],row["mergeCommit"],utc(row["createdAt"]),utc(row["mergedAt"]),
                        row.get("actor"),utc(row["observedAt"]),row.get("reviewCountReturned")))
            for row in jsonl(directory/"git-members.jsonl"):
                path = text(row["path"], 450)
                db.execute("""insert into git_member(commit_sha,path,kind,change_status,before_blob,blob,ordinal,before_mode,after_mode)
                              values(?,?,?,?,?,?,?,?,?)""", (
                    row["commit"],path,text(row["pathKind"], 50),text(row["status"], 12),git_obj(row.get("beforeObject")),
                    git_obj(row.get("afterObject")),row["memberOrdinal"],row.get("beforeMode"),row.get("afterMode")))
            if "git-branch-members.jsonl" in captures:
                for row in jsonl(directory/"git-branch-members.jsonl"):
                    db.execute("""insert into branch_member(pr,branch,main,path,blob,main_blob,relation,observed,source_ordinal)
                                  values (?,?,?,?,?,?,?,?,?)""", (
                        row["prNumber"],sha(row["branchCommit"],HEX40,"Invalid branch commit"),row["mainCommit"],
                        text(row["path"],450),git_obj(row["branchAfterObject"]),git_obj(row["mainAfterObject"]),
                        text(row["comparison"],55),utc(row["observedAt"]),row["memberOrdinal"]))
            if "git-frontier.jsonl" in captures:
                db.executemany("insert into frontier values (?,?,?,?,?)",
                    ((row["checkpoint"],row["path"],row["pathKind"],sha(row["object"],HEX40,"Invalid frontier blob"),row["mode"])
                     for row in jsonl(directory/"git-frontier.jsonl")))
            if "solved-public.jsonl" in captures:
                db.executemany("insert or ignore into solved values (?,?,?,?,?,?,?,?,?)", (
                    (sha(row["sourceRowSha256"],HEX64,"Outcome row hash"),utc(row["reportedCreatedAt"]),row.get("reportedHandle"),
                     text(row["target"],450),public_pr(row.get("publicPrUrl")),row.get("reportedOutcome"),
                     json.dumps(row.get("reportedContributorHandles")),public_receipt(row.get("publicReceiptUrl")),row.get("reportedStep"))
                    for row in jsonl(directory/"solved-public.jsonl")))
            def scalar(sql):
                return db.execute(sql).fetchone()[0]
            last = db.execute("select seq,hash,received from receipt order by seq desc limit 1").fetchone()
            need(last is not None, "No verified public receipts")
            captured = source["ledger"].get("verified_through",{})
            need(source["ledger"]["source"] == SITE and source["ledger"]["receipt_count"] == last[0] and
                 (captured.get("seq"),captured.get("hash"),captured.get("receivedAt")) == last and
                 source["ledger"]["receipts_sha256"] == captures["ledger-receipts.jsonl"],
                 "Receipt import does not match the captured checkpoint")
            ref = source["git"].get("refObservation",{})
            observed = ref.get("observedAt") or ref.get("observed_at")
            need(ref.get("ref") == "refs/heads/main" and ref.get("commit") == git_head.get("commit") and observed,
                 "Missing exact observed public main checkpoint")
            git_cut = {name:git_head[name] for name in ("commit","tree","committerTime") if name in git_head}
            git_cut["observedAt"] = utc(observed)
            if source["ledger"].get("status") != "verified":
                raise ValueError("The public receipt prefix is not verified")
            commitments = source["git"].get("fileCommitments",{})
            for name in ("git-members.jsonl","git-commits.jsonl","git-frontier.jsonl"):
                if name in captures:
                    need(commitments.get(name,{}).get("sha256") == captures[name], "Git capture digest mismatch: "+name)
            counts = {name: scalar(sql) for name,sql in {
                "receipts": "select count(*) from receipt",
                "submissions": "select count(*) from submission",
                "multiMemberSubmissions": "select count(*) from submission where member_count>1",
                "signedManifestEvidence": "select count(*) from checked_manifest",
                "commits": "select count(*) from git_commit",
                "gitMembers": "select count(*) from git_member",
                "multiMemberCommits": "select count(*) from git_commit where members>1",
                "openingPaths": "select count(*) from frontier where checkpoint='opening'",
                "currentPaths": "select count(*) from frontier where checkpoint='cutoff'",
                "matchingReceipts": "select count(*) from receipt r where exists(select 1 from git_member g where g.path=r.path and g.blob=r.blob)",
                "matchingLandingVersions": "select count(*) from git_member g where exists(select 1 from receipt r where g.path=r.path and g.blob=r.blob)",
                "matchingCurrentReceipts": "select count(*) from receipt r where exists(select 1 from frontier f where f.checkpoint='cutoff' and f.path=r.path and f.blob=r.blob)",
                "reportedOutcomes": "select count(*) from solved",
                "rateFreeComparisons": "select count(*) from comparison",
                "reportedCreditLookups": "select count(*) from legacy_report",
                "reportedPrTimelines": "select count(*) from pr_record",
                "branchMembers": "select count(*) from branch_member",
                "branchOutsidePairedMainDelta": "select count(*) from branch_member where relation='outside-this-main-delta'",
            }.items()}
            counts["provisionallyPriced"] = 0
            counts["laterReportedPrMerges"] = db.execute("select count(*) from pr_record where merged > ?",(git_cut["observedAt"],)).fetchone()[0]
            credit_summary = (source["credit"] or {}).get("credit_summary", {}).get("data", {})
            meta = {"creditSummary": {key:credit_summary.get(key) for key in ("count","latest_merge","live_updated")},
                    "profile":"lts-public-reconstruction/1","revision":version,"nonposting":True,"counts":counts,
                    "receiptCut":{"sequence":last[0],"hash":last[1],"lastReceivedAt":last[2],"observedAt":source["ledger"]["first_observed_at"]},
                    "gitCut":git_cut,"sourceDigests":captures,"sourceCheckpoints":source,
                    "receiptKinds":dict(db.execute("select kind,count(*) from receipt group by kind")),
                    "gitKinds":dict(db.execute("select kind,count(*) from git_member group by kind"))}
            db.execute("insert into metadata values (?)", (json.dumps(meta,sort_keys=True),))
        os.replace(candidate, target)
        return meta
    finally:
        candidate.unlink(missing_ok=True)

def page(db, query):
    values = parse_qs(query, keep_blank_values=True, max_num_fields=4)
    if any(key not in {"view","page","q"} or len(entries)!=1 for key,entries in values.items()):
        raise ValueError("Invalid selection")
    view = values.get("view", ["receipts"])[0]
    page_number = int(values.get("page", ["1"])[0])
    q = values.get("q", [""])[0]
    need(1 <= page_number <= 20_000 and len(q) <= 100, "Invalid page query")
    pattern = "%" + q.replace("\\","\\\\").replace("%","\\%").replace("_","\\_") + "%"
    where = " like ? escape '\\'"
    if view == "receipts":
        sql = "select r.*, exists(select 1 from checked_manifest m where m.id=r.submission) as manifest_evidence, exists(select 1 from frontier f where f.checkpoint='cutoff' and f.path=r.path and f.blob=r.blob) as at_main_cut, (select count(*) from git_member g where g.path=r.path and g.blob=r.blob) as matches from receipt r "
        sql += "where (path" + where + " or submitter" + where + " or submission" + where + " or cast(seq as text)" + where + ") order by seq desc"
        params = [pattern] * 4
    elif view == "versions":
        sql = """select g.*,c.committed,c.authored,c.pr,c.source,c.tree,
            p.pr as matched_pr,p.opened as pr_opened,p.merged as pr_merged,p.actor as pr_actor,p.review_count,
            (select count(*) from receipt r where g.path=r.path and g.blob=r.blob) as matches
            from git_member g join git_commit c on c.sha=g.commit_sha left join pr_record p on p.commit_sha=c.sha
            where (g.path""" + where + " or c.sha" + where + " or cast(c.pr as text)" + where + ") order by git_row desc"
        params = [pattern] * 3
    elif view == "batches":
        sql = "select s.* from submission s where member_count>1 and (id" + where + ") order by last_seq desc"
        params = [pattern]
    elif view == "outcomes":
        sql = "select * from solved where (target" + where + " or handle" + where + " or pr_url" + where + ") order by reported_created_at desc, sha"
        params = [pattern] * 3
    elif view == "comparisons":
        sql = "select * from comparison where category"+where+" or id"+where+" order by id"
        params = [pattern,pattern]
    elif view == "branches":
        sql = "select * from branch_member where path"+where+" or cast(pr as text)"+where+" order by pr desc, source_ordinal"
        params = [pattern,pattern]
    elif view == "credits":
        sql = "select * from legacy_report where path"+where+" or cast(pr as text)"+where+" order by reported_merge desc, pr"
        params = [pattern,pattern]
    else:
        raise ValueError("Unknown observation type")
    rows = [dict(row) for row in db.execute(sql + " limit ? offset ?", (*params, PAGE_SIZE + 1,(page_number-1)*PAGE_SIZE))]
    meta = json.loads(db.execute("select value from metadata").fetchone()[0])
    public = {key:meta[key] for key in ("profile","revision","nonposting","receiptCut","gitCut","counts","receiptKinds","gitKinds","creditSummary")}
    return {**public,"view":view,"page":page_number,"q":q,"records":rows[:PAGE_SIZE],"hasNext":len(rows)>PAGE_SIZE}

def serve(target, pin):
    token = os.environ.get("LTS_PUBLIC_RECONSTRUCTION_CAPABILITY","")
    need(HEX64.fullmatch(token) and HEX64.fullmatch(pin) and file_digest(target)==pin, "Unverified reconstruction source")
    uri = target.resolve().as_uri() + "?mode=ro&immutable=1"
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass
        def do_GET(self):
            authenticated = hmac.compare_digest(self.headers.get("Authorization",""), "Bearer "+token)
            u = urlsplit(self.path)
            if not authenticated or u.path != "/v1/reconstruction":
                self.send_error(404)
                return
            try:
                with sqlite3.connect(uri, uri=True) as db:
                    db.row_factory = sqlite3.Row
                    data = json.dumps(page(db,u.query),separators=(",",":")).encode()
                need(len(data) <= 65536, "Page exceeds native response bound")
            except (ValueError,TypeError):
                self.send_error(400)
                return
            self.send_response(200)
            self.send_header("Content-Type","application/json")
            self.send_header("Cache-Control","private, no-store")
            self.send_header("Content-Length",str(len(data)))
            self.end_headers()
            self.wfile.write(data)
    with ThreadingHTTPServer(("127.0.0.1",0),Handler) as server:
        print("http://127.0.0.1:" + str(server.server_port),flush=True)
        server.serve_forever()

if __name__ == "__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    action=cli.add_subparsers(dest="action",required=True)
    ingest=action.add_parser("build")
    ingest.add_argument("captures",type=Path)
    ingest.add_argument("database",type=Path)
    local=action.add_parser("serve")
    local.add_argument("database",type=Path)
    local.add_argument("expected_sha256")
    args=cli.parse_args()
    if args.action=="build":
        print(json.dumps(build(args.captures,args.database),indent=2,sort_keys=True))
    else:
        serve(args.database,args.expected_sha256)
