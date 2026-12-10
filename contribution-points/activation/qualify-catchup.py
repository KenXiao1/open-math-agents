"""Rehearse durable fictional source cuts and fail-closed visibility on owned PostgreSQL."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
from pathlib import Path
import selectors
import subprocess
import sys
import time

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from portable import DB, Local, jlit, lit

SQL = Path(__file__).with_name("catchup.sql")
INTAKE = "fixture:intake"
VALIDATION = "fixture:verification"
NS = "activation_catchup."
ACCEPTED = "7ffabf008270066ddd035a60847f1de146405636"
A, B, C = ("fixture:epoch-" + name for name in "abc")


def pg_json(value):
    # All fixture keys are ASCII. PostgreSQL jsonb orders object keys by length, then bytes.
    if isinstance(value, dict):
        return {key: pg_json(value[key]) for key in sorted(value, key=lambda x: (len(x), x))}
    if isinstance(value, list):
        return [pg_json(member) for member in value]
    return value


def digest(value):
    return sha256(json.dumps(pg_json(value), ensure_ascii=False).encode()).hexdigest()


ROSTER = {stream: digest(["independent-coverage-origin/1", stream]) for stream in (INTAKE, VALIDATION)}
CONTEXT = {"acceptedSource": ACCEPTED, "candidateSource": "1" * 40,
           **{key: digest(["fixture-detached-context", key]) for key in
              ("historyScope", "ownerApprovals", "policy", "priorityMechanism", "protectedLegacy")}}
JOURNAL = digest(["immutable-exact-fictional-journal/1", "baseline-obligations", "no-new-posting"])


def event_digest(stream, event):
    return digest(["catchup-event/1", stream, event])


def segment_digest(stream, after, head, events):
    return digest(["catchup-source-segment/1", stream, after, head, events[-1][0],
                   [[event[0], event_digest(stream, event)] for event in events]])


def event(position, ordinal, label, disposition, *, batch=None, prior=None, predecessor=None, person=None):
    item = f"fixture:work-{ordinal:05}"
    prefix = f"fixture:{label}"
    if prior is None:
        problem = f"fixture:problem-{ordinal % 16}"
        priority = digest(["original-receipt", item]) if disposition == "recognized" else None
        if disposition == "recognized" and person is None:
            person = f"fixture:author-{ordinal % 12}"
    else:
        problem = prior[10]
        if person is None:
            person = prior[9] or "fixture:late-author"
        priority = prior[12] or digest(["original-receipt", item])
    batch_name, member, members = batch or (f"{prefix}-{ordinal:05}", 1, 1)
    amendment = digest(["fixture-approved-amendment", item, disposition]) if disposition in (
        "corrected", "withdrawn") else None
    return [position, f"{prefix}-{ordinal:05}", batch_name, member, members, item,
            prior[6] + 1 if prior is not None else 1, predecessor, disposition, person, problem,
            digest(["signed-fixture-source-evidence", label, ordinal]), priority, amendment]


def statement(function, *args):
    return f"select {NS}{function}({','.join(args)});"


def read(lab, generation=None, scope="aggregate", key=None, after=None, limit=200):
    return json.loads(lab.query(statement("read_epoch", str(generation) if generation is not None else "null",
                                          lit(scope), lit(key), lit(after), str(limit))))


def ingest(stream, rows):
    return statement("ingest", lit(stream), jlit(rows))


def verification(stream, after, head, rows, expected=None):
    return statement("verify_segment", lit(stream), str(after), lit(head), str(rows[-1][0]),
                     lit(expected or segment_digest(stream, after, head, rows)))


def expiry_after(seconds=300):
    return (datetime.now(timezone.utc) + timedelta(seconds=seconds)).isoformat()


def prepare(epoch, cuts, outstanding, expiry, journal=JOURNAL):
    return statement("prepare", lit(epoch), jlit(cuts), jlit(outstanding), lit(journal), lit(expiry) + '::timestamptz')


def prepare_transaction(body):
    return "begin isolation level repeatable read;" + body + "commit;"


def approve(epoch, identity, approval):
    return statement("approve_publication", lit(epoch), lit(identity), lit(approval))


def switch(generation, target, approval, rollback=False):
    return statement("switch_epoch", str(generation), lit(target), lit(approval), str(rollback).lower())


def amendment(stream, row):
    return statement("approve_amendment", lit(event_digest(stream, row)), lit(row[13]))


def refusal(lab, evidence, label, body, role, error):
    result = lab.outcome(body, role=role)
    assert result.returncode and error in result.stderr, (label, result.returncode, result.stderr)
    evidence[label] = result.stderr.strip().splitlines()[-1]


@contextmanager
def open_transaction(lab, role, opening):
    # A ready marker after the prelude lets a second connection observe the overlap.
    env = {**lab.base, "PGHOST": "127.0.0.1", "PGPORT": str(lab.port), "PGDATABASE": DB,
           "PGUSER": "l3_" + role, "PGPASSWORD": lab.passwords[role]}
    with subprocess.Popen([lab.pg / "psql", "-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1"],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          text=True, env=env) as connection:
        try:
            connection.stdin.write("\\o /dev/null\n" + opening + "\n\\o\nselect txid_current_snapshot();\n")
            connection.stdin.flush()
            with selectors.DefaultSelector() as selector:
                selector.register(connection.stdout, selectors.EVENT_READ)
                assert selector.select(10), "repeatable snapshot did not start"
                started = connection.stdout.readline().strip()
                assert ":" in started, started
            yield connection
        finally:
            if connection.poll() is None:
                connection.kill()
                connection.wait(timeout=10)


def compare_manifest(receipt, epoch, populations, expected_items, cutoff):
    manifest = receipt["manifest"]
    current = {}
    approvals = []
    for stream, rows in expected_items.items():
        for row in rows:
            identity = event_digest(stream, row)
            if row[6] > current.get(row[5], (0, None, None))[0]:
                current[row[5]] = (row[6], identity, row[8])
            if row[13]:
                approvals.append([identity, row[13]])
    canonical_projection = [[item, current[item][1]] for item in sorted(current)]
    outstanding = [item for item in sorted(current) if current[item][2] in ("held", "pending")]
    expected_manifest = {
        "schema": "catchup-activation-manifest/1", "scope": "fictional-rehearsal", "epoch": epoch,
        "posting": False, "context": CONTEXT, "sourcePopulation": populations, "journal": JOURNAL,
        "projection": digest(["catchup-projection/1", canonical_projection]),
        "population": len(current), "outstanding": outstanding, "approvedAmendments": sorted(approvals),
        "freshUntil": datetime.fromisoformat(cutoff).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
    }
    assert manifest == expected_manifest and receipt["identity"] == digest(expected_manifest), receipt
    return dict(Counter(status for _, _, status in current.values()))


def workload(pg, size):
    assert size % 32 == 0
    historical = {stream: [] for stream in ROSTER}
    for ordinal in range(size):
        stream = INTAKE if ordinal % 2 == 0 else VALIDATION
        position = len(historical[stream]) + 1
        status = {0: "pending", 1: "held"}.get(ordinal, "recognized")
        historical[stream].append(event(position, ordinal, "history", status,
                                        batch=(f"fixture:import-{(position - 1) // 16}",
                                               (position - 1) % 16 + 1, 16)))
    heads = {key: {"coverageAnchor": pin, "through": 0, "identity": pin} for key, pin in ROSTER.items()}
    refusals = {}
    timing = {}

    def record(label, started):
        timing[label] = round(time.perf_counter() - started, 6)

    started = time.perf_counter()
    with Local(pg) as lab:
        record("owned_cluster_bootstrap_seconds", started)
        migration = SQL.read_text()
        started = time.perf_counter()
        refusal(lab, refusals, "migration_rollback", migration.removesuffix("commit;\n") + "select 1/0;",
                "admin", "division by zero")
        assert lab.query("select to_regnamespace('activation_catchup') is null;", role="admin") == "t"
        lab.query(migration, role="admin")
        assert read(lab) == {"status": "legacy", "generation": 0}
        lab.query(statement("configure", jlit(ROSTER), jlit(CONTEXT)), role="setup")
        record("checked_migration_seconds", started)

        def verify(stream, rows):
            prior = heads[stream]
            observed = segment_digest(stream, prior["through"], prior["identity"], rows)
            verification_sql = verification(stream, prior["through"], prior["identity"], rows, observed)
            assert lab.query(verification_sql, role="qualification") == "t"
            heads[stream] = {**prior, "through": rows[-1][0], "identity": observed}
            return verification_sql

        def cuts():
            return {stream: end["through"] for stream, end in heads.items()}

        rows = historical[INTAKE][:16]
        anchor = ROSTER[INTAKE]
        refusal(lab, refusals, "wrong_role", ingest(INTAKE, rows), "reader", "permission denied")
        refusal(lab, refusals, "private_table", "select * from activation_catchup.intake;", "writer",
                "permission denied")
        refusal(lab, refusals, "unknown_stream", ingest("fixture:unrostered", rows), "writer", "foreign key")
        refusal(lab, refusals, "catchup_rollback", "begin;" + ingest(INTAKE, rows) + "select 1/0;",
                "writer", "division by zero")
        refusal(lab, refusals, "missing_member_after_abort", verification(INTAKE, 0, anchor, rows),
                "qualification", "missing or mismatched members")
        assert lab.query(ingest(INTAKE, list(reversed(rows[1:]))), role="writer") == "15"
        refusal(lab, refusals, "late_first_member_gap", verification(INTAKE, 0, anchor, rows),
                "qualification", "missing or mismatched members")
        assert lab.query(ingest(INTAKE, rows[:1]), role="writer") == "1"
        refusal(lab, refusals, "split_batch", verification(INTAKE, 0, anchor, rows[:-1]),
                "qualification", "split or mismatch")
        refusal(lab, refusals, "wrong_commitment", verification(INTAKE, 0, anchor, rows, "f" * 64),
                "qualification", "missing or mismatched members")
        refusal(lab, refusals, "skip_checkpoint", verification(INTAKE, 1, anchor, rows[1:]),
                "qualification", "discontinuous")
        conflict = [*rows[0]]
        conflict[11] = "a" * 64
        refusal(lab, refusals, "conflicting_retry", ingest(INTAKE, [conflict]), "writer",
                "conflicting catch-up event identity")

        def history(stream):
            last = None
            for offset in range(0, len(historical[stream]), 128):
                segment = historical[stream][offset:offset + 128]
                inserted = len(segment) - (16 if offset == 0 and stream == INTAKE else 0)
                assert lab.query(ingest(stream, segment), role="writer") == str(inserted)
                last = verify(stream, segment)
            return last

        started = time.perf_counter()
        with ThreadPoolExecutor(max_workers=2) as pool:
            receipts = list(pool.map(history, (INTAKE, VALIDATION)))
        record("concurrent_historical_ingest_and_verify_seconds", started)
        assert lab.query(ingest(INTAKE, rows), role="writer") == "0"

        started = time.perf_counter()
        # Immediate stop uses PostgreSQL's normal crash recovery while retaining the owned database.
        subprocess.run([lab.pg / "pg_ctl", "-D", lab.data, "-m", "immediate", "-w", "stop"],
                       env=lab.base, check=True, capture_output=True, timeout=15)
        lab.restart()
        for verification_sql in receipts:
            assert lab.query(verification_sql, role="qualification") == "f"
        record("crash_restart_and_checkpoint_retry_seconds", started)

        begin_outstanding = ["fixture:work-00000", "fixture:work-00001"]
        end = expiry_after()
        old_receipt = json.loads(lab.query(prepare_transaction(prepare(A, cuts(), begin_outstanding, end)),
                                           role="projection"))
        assert compare_manifest(old_receipt, A, heads, historical, end) == {
            "pending": 1, "held": 1, "recognized": size - 2,
        }
        approval_a = digest(["fictional-owner-approved", old_receipt["identity"]])
        lab.query(approve(A, old_receipt["identity"], approval_a), role="authority")
        assert lab.query(switch(0, A, approval_a), role="authority") == "1"
        assert read(lab, 1)["summary"] == {"pending": 1, "held": 1, "recognized": size - 2}

        # Wrong predecessor is run against the same interface, then the whole transaction is discarded.
        started = time.perf_counter()
        before = []
        for offset, ordinal, disposition in ((1, 0, "recognized"), (2, 2, "corrected"), (3, 3, "withdrawn")):
            home_stream = INTAKE if ordinal % 2 == 0 else VALIDATION
            prior = historical[home_stream][ordinal // 2]
            before.append(event(heads[INTAKE]["through"] + offset, ordinal, "prebarrier", disposition,
                                batch=("fixture:prebarrier-batch", offset, 3), prior=prior,
                                predecessor=event_digest(home_stream, prior),
                                person="fixture:correct-recipient" if ordinal == 2 else None))
        bad_chain = [before[0][:], *before[1:]]
        bad_chain[0][7] = "a" * 64
        bad_verify = verification(INTAKE, heads[INTAKE]["through"], heads[INTAKE]["identity"], bad_chain)
        bad_cut = {**cuts(), INTAKE: bad_chain[-1][0]}
        def role(name):
            return f"set local role l3_{name};"

        refusal(lab, refusals, "wrong_predecessor",
                "begin isolation level repeatable read;" + role("writer") + ingest(INTAKE, bad_chain) +
                role("qualification") + bad_verify + role("projection") +
                prepare(B, bad_cut, ["fixture:work-00001"], end) + "commit;",
                "admin", "missing event predecessor or authorized correction")
        refusal(lab, refusals, "correction_ingest_rollback", "begin;" + ingest(INTAKE, before) + "select 1/0;",
                "writer", "division by zero")
        assert lab.query(ingest(INTAKE, before), role="writer") == "3"
        refusal(lab, refusals, "unverified_prebarrier_tail",
                prepare_transaction(prepare(B, cuts(), ["fixture:work-00001"], end)), "projection",
                "pre-barrier intake remains outside a verified source cut")
        verify(INTAKE, before)
        historical[INTAKE].extend(before)
        refusal(lab, refusals, "unauthorized_amendment",
                prepare_transaction(prepare(B, cuts(), ["fixture:work-00001"], end)), "projection",
                "missing event predecessor or authorized correction")
        refusal(lab, refusals, "correction_approval_rollback",
                "begin;" + amendment(INTAKE, before[1]) + "select 1/0;", "authority", "division by zero")
        assert lab.query(f"select count(*) from {NS}amendment_approval;", role="admin") == "0"
        for row in before[1:]:
            lab.query(amendment(INTAKE, row), role="authority")
        refusal(lab, refusals, "omitted_held",
                prepare_transaction(prepare(B, cuts(), [], end)), "projection",
                "outstanding inventory differs")
        refusal(lab, refusals, "projection_rollback",
                "begin isolation level repeatable read;" +
                prepare(B, cuts(), ["fixture:work-00001"], end) + "select 1/0;", "projection",
                "division by zero")
        assert lab.query(statement("prepared", lit(B)), role="projection") == ""
        record("late_revision_correction_and_recovery_seconds", started)

        started = time.perf_counter()
        barrier_cuts = cuts()
        barrier_heads = heads.copy()
        during = [event(heads[VALIDATION]["through"] + offset, size + offset, "during", disposition,
                        batch=("fixture:during-batch", offset, 2))
                  for offset, disposition in ((1, "held"), (2, "recognized"))]
        with open_transaction(lab, "projection", "begin isolation level repeatable read;") as connection:
            assert lab.query(ingest(VALIDATION, during), role="writer") == "2"
            verify(VALIDATION, during)
            assert read(lab, 1)["epoch"] == A
            out, err = connection.communicate(prepare(B, barrier_cuts, ["fixture:work-00001"], end) + "\ncommit;\n",
                                              timeout=15)
            assert connection.returncode == 0, err
        capture = json.loads(out)
        expected_b = compare_manifest(capture, B, barrier_heads, historical, end)
        assert expected_b == {"held": 1, "corrected": 1, "withdrawn": 1, "recognized": size - 3}
        historical[VALIDATION].extend(during)
        assert json.loads(lab.query(statement("prepared", lit(B)), role="authority")) == capture
        record("concurrent_snapshot_projection_seconds", started)

        started = time.perf_counter()
        approval_b = digest(["fictional-owner-approved", capture["identity"]])
        refusal(lab, refusals, "wrong_exact_manifest",
                approve(B, old_receipt["identity"], approval_b), "authority", "exact epoch")
        refusal(lab, refusals, "unapproved_publication", switch(1, B, approval_b), "authority",
                "exact epoch publication approval required")
        refusal(lab, refusals, "approval_rollback",
                "begin;" + approve(B, capture["identity"], approval_b) + "select 1/0;",
                "authority", "division by zero")
        refusal(lab, refusals, "approval_still_uncommitted", switch(1, B, approval_b), "authority",
                "exact epoch publication approval required")
        lab.query(approve(B, capture["identity"], approval_b), role="authority")
        with open_transaction(lab, "authority", "begin;" + switch(1, B, approval_b)) as connection:
            # Approval exists and the new pointer was written, but readers still see the old epoch.
            assert read(lab, 1)["epoch"] == A
            _, err = connection.communicate("select 1/0;\n", timeout=15)
            assert connection.returncode and "division by zero" in err, err
            refusals["reader_switch_rollback"] = err.strip()
        assert read(lab, 1)["epoch"] == A
        # Both contenders can commit a real change at generation 1 in isolation.
        rollback_legacy = digest(["authorized-fixture-rollback", 1, None])
        with ThreadPoolExecutor(max_workers=2) as pool:
            contenders = list(pool.map(lambda sql: lab.outcome(sql, role="authority"),
                                       (switch(1, B, approval_b), switch(1, None, rollback_legacy, True))))
        assert sum(result.returncode == 0 for result in contenders) == 1
        loser = next(result for result in contenders if result.returncode)
        assert "visibility changed" in loser.stderr
        refusals["contended_switch"] = loser.stderr.strip()
        current = read(lab)
        generation = current["generation"]
        assert generation == 2
        if contenders[0].returncode:
            assert current["status"] == "legacy"
            assert lab.query(switch(generation, B, approval_b), role="authority") == str(generation + 1)
            generation += 1
        assert lab.query(switch(generation - 1, B, approval_b), role="authority") == str(generation)
        assert read(lab, 1) == {"status": "changed", "generation": generation}
        assert read(lab, generation)["summary"] == expected_b
        assert len(read(lab, generation, "profile", "fixture:correct-recipient")["records"]) == 1
        problem_page = read(lab, generation, "problem", "fixture:problem-2", limit=3)
        second_page = read(lab, generation, "problem", "fixture:problem-2",
                           after=problem_page["records"][-1]["item"], limit=3)
        assert problem_page["epoch"] == second_page["epoch"] == B
        assert problem_page["records"][-1]["item"] < second_page["records"][0]["item"]
        refusal(lab, refusals, "unpinned_continuation", statement(
            "read_epoch", "null", lit("problem"), lit("fixture:problem-2"),
            lit(problem_page["records"][-1]["item"]), "3"), "reader", "invalid bounded rehearsal read")
        refusal(lab, refusals, "regressive_forward", switch(generation, A, approval_a), "authority",
                "cannot regress source cuts")
        rolled = generation + 1
        assert lab.query(switch(generation, A, digest(["restore-previous", generation]), True),
                         role="authority") == str(rolled)
        assert read(lab, generation) == {"status": "changed", "generation": rolled}
        assert read(lab, rolled)["summary"] == {"pending": 1, "held": 1, "recognized": size - 2}
        record("approval_reader_switch_cas_and_rollback_seconds", started)

        started = time.perf_counter()
        after = [event(heads[INTAKE]["through"] + 1, size + 3, "after", "recognized")]
        assert lab.query(ingest(INTAKE, after), role="writer") == "1"
        verify(INTAKE, after)
        historical[INTAKE].extend(after)
        final_outstanding = ["fixture:work-00001", f"fixture:work-{size + 1:05}"]
        expires = expiry_after()
        receipt_c = json.loads(lab.query(prepare_transaction(prepare(C, cuts(), final_outstanding, expires)),
                                         role="projection"))
        expected_c = compare_manifest(receipt_c, C, heads, historical, expires)
        assert expected_c == {"held": 2, "recognized": size - 1, "withdrawn": 1, "corrected": 1}
        approval_c = digest(["fictional-owner-approved", receipt_c["identity"]])
        lab.query(approve(C, receipt_c["identity"], approval_c), role="authority")
        assert lab.query(switch(rolled, C, approval_c), role="authority") == str(rolled + 1)
        assert read(lab, rolled + 1)["summary"] == expected_c
        # An expiry below the checked database time cannot replace the last successful projection.
        stale = "fixture:stale"
        end_stale = expiry_after(seconds=0.6)
        receipt_stale = json.loads(lab.query(
            prepare_transaction(prepare(stale, cuts(), final_outstanding, end_stale)), role="projection"))
        stale_approval = digest(["fixture-stale-plan", receipt_stale["identity"]])
        lab.query(approve(stale, receipt_stale["identity"], stale_approval), role="authority")
        lab.query("select pg_sleep(greatest(0, extract(epoch from " + lit(end_stale) +
                  "::timestamptz - clock_timestamp())));", role="authority")
        refusal(lab, refusals, "stale_cut", switch(rolled + 1, stale, stale_approval), "authority", "epoch is stale")
        assert read(lab, rolled + 1)["summary"] == expected_c
        record("post_barrier_forward_recovery_and_stale_refusal_seconds", started)

        return {"historicalEvents": size, "finalEvents": sum(len(rows) for rows in historical.values()),
                "sourceHeads": heads, "finalDispositions": expected_c, "postgres": lab.version,
                "epochs": {receipt["manifest"]["epoch"]: receipt for receipt in (old_receipt, capture, receipt_c)},
                "visibilityWinner": "publication" if contenders[0].returncode == 0 else "legacy rollback",
                "generationAfterRecovery": rolled + 1, "refusals": refusals, "timings": timing,
                "posting": False}


def seed_native_review(lab, ledger=None, candidate_source=None):
    """Prepare two only-fictional epochs for the native sidecar's owned cluster."""
    primary = "fixture:fixture-author"
    secondary = "fixture:fixture-beneficiary"
    problem = "fixture:problem-erdos17.erdos_17"
    lab.query(SQL.read_text(), role="admin")
    context = {**CONTEXT, "protectedLegacy": ledger["legacy"]} if ledger else CONTEXT
    if candidate_source is not None:
        context = {**context, "candidateSource": candidate_source}
    journal = ledger["journal"] if ledger else JOURNAL
    lab.query(statement("configure", jlit(ROSTER), jlit(context)), role="setup")
    first = event(1, 0, "native-before", "recognized", person=primary)
    held = event(2, 1, "native-before", "held", person=secondary)
    first[10] = held[10] = problem
    baseline = [first, held]
    for ordinal in range(2, 13):
        additional = event(ordinal + 1, ordinal, "native-before", "recognized", person=primary)
        additional[10] = problem
        baseline.append(additional)
    through = len(baseline)
    lab.query(ingest(INTAKE, baseline), role="writer")
    lab.query(verification(INTAKE, 0, ROSTER[INTAKE], baseline), role="qualification")
    cutoff = expiry_after(3600)
    cuts = {INTAKE: through, VALIDATION: 0}
    exact_a = json.loads(lab.query(prepare_transaction(
        prepare(A, cuts, [held[5]], cutoff, journal)), role="projection"))
    approval_a = digest(["fictional-native-publication", exact_a["identity"]])
    lab.query(approve(A, exact_a["identity"], approval_a), role="authority")
    assert lab.query(switch(0, A, approval_a), role="authority") == "1"
    corrected = event(through + 1, 0, "native-successor", "corrected", prior=first, person=secondary,
                      predecessor=event_digest(INTAKE, first))
    accepted = event(through + 2, 1, "native-successor", "recognized", prior=held,
                     predecessor=event_digest(INTAKE, held))
    delta = [corrected, accepted]
    since = segment_digest(INTAKE, 0, ROSTER[INTAKE], baseline)
    lab.query(ingest(INTAKE, delta), role="writer")
    lab.query(verification(INTAKE, through, since, delta), role="qualification")
    lab.query(amendment(INTAKE, corrected), role="authority")
    exact_b = json.loads(lab.query(prepare_transaction(
        prepare(B, {**cuts, INTAKE: through + 2}, [], cutoff, journal)), role="projection"))
    assert all(receipt["manifest"]["journal"] == journal and receipt["manifest"]["context"]["protectedLegacy"] == context["protectedLegacy"] for receipt in (exact_a, exact_b))
    approval_b = digest(["fictional-native-publication", exact_b["identity"]])
    lab.query(approve(B, exact_b["identity"], approval_b), role="authority")

    def advance():
        assert lab.query(switch(1, B, approval_b), role="authority") == "2"

    def rollback():
        reversal = digest(["fictional-native-rollback", exact_a["identity"], exact_b["identity"]])
        assert lab.query(switch(2, A, reversal, True), role="authority") == "3"

    return {"people": (primary, secondary), "problem": problem, "expires": cutoff,
            "epochs": (A, B), "advance": advance, "rollback": rollback}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pg-bin", type=Path, required=True)
    parser.add_argument("--sizes", type=int, nargs="+", choices=(256, 1024, 4096), default=(256, 1024, 4096))
    args = parser.parse_args()
    print(json.dumps({"profile": "fictional-catchup-rehearsal/1",
                      "implementationSha256": sha256(SQL.read_bytes()).hexdigest(),
                      "qualificationSha256": sha256(Path(__file__).read_bytes()).hexdigest(),
                      "prespecSha256": sha256(Path(__file__).with_name("qualify-catchup-prespec.md").read_bytes()).hexdigest(),
                      "workloads": [workload(args.pg_bin, size) for size in args.sizes]},
                     indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
