"""Qualify the guarded HTTP reader against an actual disposable PostgreSQL exact ledger."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.server import HTTPServer
import json
from pathlib import Path
import subprocess
from threading import Barrier, Thread
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, build_opener, ProxyHandler

from run import Handler, install_reader, statement
from seed import (
    ATOMS, BOOKED, EFFECT, POLICY, TARGET, UNPRICED, authorize_journal, book, publish, query, reviewed_demo,
    seed_demo,
)
from portable import Local, jlit, lit, pin
from portable_rc import boot_native, rc
from qualification_support import counts, expect_error


def test_read_controls(lab, reader, request, v2):
    former = request("contributor", "fixture-former")
    assert former["status"] == "current" and former["complete"] is False
    assert {item["id"] for item in former["records"]} == {BOOKED, UNPRICED}
    booked, unpriced = former["records"]
    correction = next(c for c in booked["changes"] if c["type"] == "allocation")
    assert (correction["beneficiary"], correction["previous"], correction["current"], correction["delta"]) == (
        "fixture-former", "2/3", "0/1", "-2/3")
    assert booked["fictionalAccrual"]["allocation"] == []
    assert unpriced["valuation"] == {"state": "unpriced", "amount": None, "policy": None}
    assert unpriced.get("fictionalAccrual") is None
    assert [(c["type"], c["role"]["handle"]) for c in unpriced["changes"]] == [("attribution", "fixture-former")]
    exact = request("receipt", BOOKED)["records"][0]
    assert exact["accounting"] == "unposted" and exact["allocation"] == []
    assert exact["valuation"] == {"state": "proposed", "amount": "7/3", "policy": POLICY}
    assert exact["fictionalAccrual"] == {"amount": "7/3", "allocationComplete": True, "allocation": [
        {"beneficiary": "fixture-author", "amount": "5/3"},
        {"beneficiary": "fixture-reviewer", "amount": "2/3"},
    ]}
    economic = request("economic", BOOKED)
    assert economic["posting"] is False and economic["officialPoints"] is None
    assert economic["fictionalAccrual"] == exact["fictionalAccrual"]
    assert request("economic", UNPRICED)["status"] == "unavailable"
    assert request("contributor", "unrelated")["status"] == "unavailable"
    support = request("problem", TARGET)["support"]
    assert [(item["receipt"], item["relation"]) for item in support] == [
        (BOOKED, "alternative"), (UNPRICED, "prerequisite"),
    ]
    for handle, participant, constraint in [
        ("fixture-author", "fixture:fixture-reviewer", "accounts_pkey"),
        ("fixture-alias", "fixture:fixture-author", "accounts_participant_key"),
        ("Fixture-Author", "fixture:fixture-author", "accounts_handle_check"),
    ]:
        expect_error(lab.outcome(statement("new_account", lit(handle), lit(participant)), role="setup"), constraint)
    assert request("contributor", "fixture-alias")["status"] == "unavailable"
    assert {row["id"] for row in request("contributor", "fixture-author")["records"]} == {BOOKED, UNPRICED}
    journal = v2["journal"]
    policy_query = lambda head, visibility: rc("recognition_policy", lit(EFFECT), lit(head), str(visibility))
    assert lab.query(policy_query(journal["head"], journal["visibility"]), role="admin") == POLICY
    assert lab.query(policy_query("fixture:recognition-command-1", journal["visibility"]), role="admin") == ""
    assert lab.query(policy_query(journal["head"], journal["visibility"] + 1), role="admin") == ""

    for sql in [
        statement("qualify", jlit(v2)),
        statement("withdraw", lit(BOOKED), "2"),
        "select * from recognition_read.publications;",
        "select * from recognition_read.effect_receipts;",
        policy_query(journal["head"], journal["visibility"]),
        "select * from scoringrc.commands;",
        "select * from scoringrc.quotes;",
        "set default_transaction_read_only=off; select scoringrc.apply('{}'::jsonb);",
        "set default_transaction_read_only=off; create table public.illegal(a int);",
        "set default_transaction_read_only=off; create temporary table illegal(a int);",
    ]:
        expect_error(reader.outcome(sql), "permission denied")
    assert lab.query("select to_regnamespace('contribution_points_v1') is null and "
                     "to_regnamespace('lts_automated_points') is null;", role="admin") == "t"

    duplicate = {**v2, "id": "fictional-duplicate-economic-receipt"}
    digest = query(lab, "qualify", "qualification", jlit(duplicate))
    expect_error(lab.outcome(statement("publish", lit(duplicate["id"]), "0", lit(digest),
                                     "clock_timestamp()+interval '1 hour'"), role="authority"),
                 "different canonical public receipt")
    assert request("receipt", duplicate["id"])["status"] == "unavailable"


def test_cut(lab, request):
    # The longest receipt sorts first, so its value is the cursor's actual anchor.
    max_id = "fictional-" + "a" * 54
    record = reviewed_demo(max_id, "Fictional maximal cursor control", (("fixture-author", "Author"),),
                           "A separate checked fictional prerequisite.", "Reviewed by the local qualification role.", relation="prerequisite")
    canonical = "https://github.com/lefttosolve2/open-math-agents/pull/1"
    record["evidence"] = {**record["evidence"], "url": canonical}
    wrong = {**record, "evidence": {**record["evidence"], "url": "https://github.com/example/other/pull/1"}}
    expect_error(lab.outcome(statement("qualify", jlit(wrong)), role="qualification"), "invalid bounded")
    publish(lab, record, 0)
    first = request("problem", TARGET, limit=1)
    assert first["records"][0]["id"] == max_id and first["complete"] is False
    assert [item["receipt"] for item in first["support"]] == [max_id]
    assert first["records"][0]["evidence"]["url"] == canonical
    assert 0 < len(first["next"]) <= 256
    second = request("problem", TARGET, limit=1, cursor=first["next"])
    assert second["records"][0]["id"] == BOOKED and second["cutoff"] == first["cutoff"]
    assert [item["receipt"] for item in second["support"]] == [BOOKED]
    assert second["expires"] == first["expires"]
    assert request("problem", TARGET, limit=12, cursor=first["next"])["status"] == "changed"
    assert request("contributor", "fixture-author", limit=1, cursor=first["next"])["status"] == "changed"
    tampered = ("A" if first["next"][0] != "A" else "B") + first["next"][1:]
    assert request("problem", TARGET, limit=1, cursor=tampered)["status"] == "changed"
    assert query(lab, "withdraw", "authority", lit(max_id), "1") == "t"
    assert request("receipt", max_id)["status"] == "withdrawn"
    changed = request("problem", TARGET, limit=1, cursor=first["next"])
    assert changed["status"] == "changed" and "records" not in changed
    publish(lab, record, 2, "clock_timestamp()+interval '1 second'")
    expiring = request("problem", TARGET, limit=1)
    assert expiring["records"][0]["id"] == max_id
    time.sleep(1.05)
    assert request("receipt", max_id)["status"] == "stale"
    assert request("problem", TARGET, limit=1, cursor=expiring["next"])["status"] == "changed"
    return len(first["next"])


def test_receipt_history(lab, request):
    receipt = "fictional-long-correction-history"
    document = reviewed_demo(receipt, "Fictional correction history", (("fixture-author", "Author 1"),
        ("fixture-reviewer", "Reviewer 1")), "Fictional support at revision 1.", "Opening revision.", relation="prerequisite")
    publish(lab, document, 0)
    for revision in range(2, 7):
        document = {**document,
            "attribution": [{"handle": "fixture-author", "label": f"Author {revision}"},
                            {"handle": "fixture-reviewer", "label": f"Reviewer {revision}"}],
            "mathematicalSupport": f"Fictional support at revision {revision}.", "reason": f"Revision {revision} correction."}
        publish(lab, document, revision - 1)

    first = request("receipt", receipt)
    second = request("receipt", receipt, cursor=first["next"])
    third = request("receipt", receipt, cursor=second["next"])
    for page in [first, second, third]:
        assert page["cutoff"] == first["cutoff"] and page["expires"] == first["expires"]
        record, = page["records"]
        assert record["id"] == receipt and record["mathematicalSupport"] == document["mathematicalSupport"]
        assert record["valuation"]["amount"] is None and "fictionalAccrual" not in record
    assert [page["complete"] for page in [first, second, third]] == [False, False, True]
    assert third["next"] is None
    pages = [page["records"][0]["changes"] for page in [first, second, third]]
    assert [len(changes) for changes in pages] == [12, 12, 1]
    history = [change for changes in reversed(pages) for change in changes]
    assert [change["reason"] for change in history] == [f"Revision {rev} correction." for rev in range(2, 7) for _ in range(5)]
    assert len({json.dumps(item, sort_keys=True) for item in history}) == 25
    assert request("receipt", BOOKED, cursor=first["next"])["status"] == "changed"
    assert request("receipt", receipt, limit=1, cursor=first["next"])["status"] == "changed"
    publish(lab, document, 6)
    changed = request("receipt", receipt, cursor=first["next"])
    assert changed["status"] == "changed" and "records" not in changed
    published = request("receipt", receipt)
    assert query(lab, "withdraw", "authority", lit(receipt), "7") == "t"
    withdrawn = request("receipt", receipt, cursor=published["next"])
    assert withdrawn["status"] == "withdrawn" and "records" not in withdrawn


def test_lifecycle(lab, reader, request, command, quote, v2):
    before = counts(lab)
    assert before == "2|4|2"
    old_page = request("problem", TARGET, limit=1)
    assert old_page["next"]
    partial, partial_quote, result = book(
        lab, 3, "correction", "7/3", "5/3", "-2/3", {"fixture-author": "5/3"}, command, quote,
        status="partial", supported=ATOMS[:1],
    )
    assert result["movement_count"] == 1 and counts(lab) == "3|5|2"
    assert request("receipt", BOOKED)["status"] == "stale"
    assert request("problem", TARGET, limit=1, cursor=old_page["next"])["status"] == "changed"
    v3 = {**v2, "journal": {**v2["journal"], "head": partial["command_id"]}}
    digest = query(lab, "qualify", "qualification", jlit(v3))
    expect_error(lab.outcome(statement("publish", lit(BOOKED), "2", lit(digest),
                                     "clock_timestamp()+interval '1 hour'"), role="authority"),
                 "current economic publication required")
    v3.update(journal=authorize_journal(lab, partial),
              mathematicalSupport="One independently checked route remains after the other was invalidated.",
              reason="One fictional support path was invalidated. The separate surviving result remained.")
    publish(lab, v3, 2)
    assert request("economic", BOOKED)["fictionalAccrual"] == {
        "amount": "5/3", "allocationComplete": True, "allocation": [{"beneficiary": "fixture-author", "amount": "5/3"}],
    }
    restored = {**v3, "mathematicalSupport": "The alternate support was verified again in the fictional control.",
                "reason": "Rechecked alternate mathematical support. Financial restoration requires separate approval."}
    publish(lab, restored, 3)
    assert request("receipt", BOOKED)["records"][0]["mathematicalSupport"] == restored["mathematicalSupport"]
    assert request("economic", BOOKED)["fictionalAccrual"]["amount"] == "5/3" and counts(lab) == "3|5|2"

    # Two distinct and independently approved restorations compete against the same head.
    plans = []
    for side in ("left", "right"):
        revision = "r4-" + side
        q = {**partial_quote, "quote_id": f"fixture:recognition-race-quote-{side}", "revision": revision,
             "baseline": "5/3", "successor": "7/3", "delta": "2/3",
             "before_state": partial_quote["after_state"], "after_state": pin(["restoration succeeded", side]),
             "prior_quote_id": partial_quote["quote_id"], "supported_atoms": ATOMS}
        c = {**partial, "command_id": f"fixture:recognition-race-{side}", "revision": revision,
             "quote_id": q["quote_id"], "quote_sha256": pin(q), "expected_predecessor": partial["command_id"],
             "allocations": {"fixture:fixture-author": "5/3", "fixture:fixture-reviewer": "2/3"}, "support_status": "accrued"}
        assert lab.query(rc("qualify_quote", jlit(q)), role="qualification") == "t"
        expect_error(lab.outcome(rc("apply", jlit(c)), role="writer"), "exact independent accounting approval unavailable")
        assert lab.query(rc("approve", jlit(c)), role="authority") == "t"
        plans.append(c)
    barrier = Barrier(2)

    def commit(current):
        barrier.wait()
        return lab.outcome(rc("apply", jlit(current)), role="writer")

    with ThreadPoolExecutor(2) as pool:
        outcomes = list(pool.map(commit, plans))
    successful = [i for i, outcome in enumerate(outcomes) if outcome.returncode == 0]
    assert len(successful) == 1
    winner = plans[successful[0]]
    first_saved = json.loads(outcomes[successful[0]].stdout)
    assert first_saved["collective_exact"] == "7/3" and first_saved["movement_count"] == 1
    expect_error(outcomes[1 - successful[0]], "predecessor mismatch")
    assert request("receipt", BOOKED)["status"] == "stale" and counts(lab) == "4|6|2"

    v5 = {**restored, "journal": authorize_journal(lab, winner),
          "reason": "Separate fictional approval restored the exact accrued share."}
    publish(lab, v5, 4)
    head = (lit(EFFECT), lit(winner["command_id"]))
    assert lab.query(rc("withdraw_visibility", *head, "0"), role="authority") == "t"
    withdrawn = request("receipt", BOOKED)
    assert withdrawn["status"] == "withdrawn" and "records" not in withdrawn
    assert request("economic", BOOKED)["status"] == "withdrawn"
    assert lab.query(rc("release_visibility", *head, "1"), role="authority") == "t"
    assert request("receipt", BOOKED)["status"] == "stale"
    v6 = {**v5, "journal": authorize_journal(lab, winner, 2),
          "reason": "Renewed exact independent publication after visibility release."}
    publish(lab, v6, 5)
    assert request("economic", BOOKED)["fictionalAccrual"]["amount"] == "7/3"
    # Pause an actual read after PG establishes its statement snapshot.
    pause = f"select pg_sleep(0.7), recognition_read.read_page('receipt',{lit(BOOKED)},null,1);"
    with ThreadPoolExecutor(1) as pool:
        in_flight = pool.submit(reader.outcome, pause)
        running = """select exists(select 1 from pg_stat_activity where
                     application_name='fictional-recognition-reader' and wait_event='PgSleep');"""
        deadline = time.monotonic() + 1
        while lab.query(running, role="admin") != "t":
            assert time.monotonic() < deadline and not in_flight.done(), "reader did not reach its live snapshot"
        assert query(lab, "withdraw", "authority", lit(BOOKED), "6") == "t"
        old = in_flight.result(timeout=3)
    assert old.returncode == 0 and json.loads(old.stdout.split("|", 1)[1])["status"] == "current"
    fresh = request("receipt", BOOKED)
    assert fresh["status"] == "withdrawn" and "records" not in fresh
    publish(lab, v6, 7)
    assert request("receipt", BOOKED)["status"] == "current"
    former = request("contributor", "fixture-former")
    assert any(c["delta"] == "-2/3" for item in former["records"] if item["id"] == BOOKED for c in item["changes"])

    # Caller loses its acknowledgement. Recover the exact receipt after an owned-cluster crash.
    lost = lab.outcome(rc("apply", jlit(winner)), role="writer")
    assert lost.returncode == 0
    del lost
    subprocess.run([lab.pg / "pg_ctl", "-D", lab.data, "-m", "immediate", "-w", "stop"],
                   env=lab.base, capture_output=True, check=True, timeout=30)
    lab.restart()
    assert json.loads(lab.query(rc("apply", jlit(winner)), role="writer")) == first_saved
    assert counts(lab) == "4|6|2"
    assert request("economic", BOOKED)["fictionalAccrual"]["amount"] == "7/3"
    log = (lab.home / "postgres.log").read_text()
    assert "automatic recovery in progress" in log or "redo starts at" in log


def exercise(pg):
    with Local(pg) as lab:
        reader = install_reader(lab)
        boot_native(lab)
        protected = "select jsonb_agg(to_jsonb(m) order by to_jsonb(m)::text) from scoring4.movements m;"
        earlier = lab.query(protected, role="admin")
        assert json.loads(earlier)
        command, quote, _, v2, _ = seed_demo(lab)
        with HTTPServer(("127.0.0.1", 0), partial(Handler, reader=reader)) as server:
            path = f"http://127.0.0.1:{server.server_port}"
            runner = Thread(target=server.serve_forever)
            runner.start()
            opener = build_opener(ProxyHandler({}))

            def get(endpoint, method="GET", token=reader.token):
                q = Request(path + endpoint, method=method, headers={"x-lts-local-recognition": token})
                try:
                    result = opener.open(q, timeout=5)
                except HTTPError as exc:
                    result = exc
                with result:
                    assert result.headers["Cache-Control"] == "private, no-store, max-age=0"
                    return result.code, json.loads(result.read())

            def request(scope, key, *, limit=12, cursor=None):
                values = {"audience": "public", "key": key}
                route = "/v1/economic-view" if scope == "economic" else "/v1/public-view"
                if scope != "economic":
                    values.update(scope=scope, limit=limit)
                if cursor is not None:
                    values["cursor"] = cursor
                code, result = get(route + "?" + urlencode(values))
                assert code == 200 and result["scope"] == scope and result["key"] == key, (code, result)
                return result

            try:
                assert get("/v1/public-view", token="absent")[0] == 404
                assert get("/v1/public-view", method="POST")[0] == 405
                assert get("/v1/public-view?audience=private&scope=receipt&key=" + BOOKED)[0] == 400
                assert get("/v1/public-view?audience=public&scope=contributor&key=Fixture-Author")[0] == 400
                test_read_controls(lab, reader, request, v2)
                cursor_size = test_cut(lab, request)
                test_lifecycle(lab, reader, request, command, quote, v2)
                test_receipt_history(lab, request)
            finally:
                server.shutdown()
                runner.join(timeout=3)
        assert lab.query(protected, role="admin") == earlier
        return {
            "postgres": lab.version, "http": "owned loopback GET only", "current": "7/3",
            "maximum_receipt_id_paginated": 64, "long_cursor_length": cursor_size,
            "former_share_delta": "-2/3", "unpriced": None,
            "separate_recognition_and_economic_authority": True,
            "canonical_single_economic_receipt": True, "role_only_revision_preserved": True,
            "one_to_one_canonical_fictional_identity": True, "support_links_stay_on_record_page": True,
            "exact_committed_receipt_policy": POLICY, "direct_policy_query_denied_to_reader": True,
            "receipt_history_pinned_pages": [12, 12, 1],
            "in_flight_read_uses_prewithdrawal_mvcc_cut": True,
            "partial_support_surviving_value": "5/3", "restoration_requires_separate_economic_approval": True,
            "competing_restorations_accepted": 1, "immediate_crash_recovery_and_retry": True,
            "journal_commands_legs_reservations": counts(lab), "prior_fictional_integer_movements_unchanged": True,
            "native_economic_schemas_absent": True, "posting": False,
        }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--pg-bin", type=Path, required=True)
    print(json.dumps(exercise(cli.parse_args().pg_bin), indent=2, sort_keys=True))
