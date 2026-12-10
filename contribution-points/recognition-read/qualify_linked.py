"""Reproduce a private two-domain exact correction and independently released read."""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess

from run import install_reader, statement
from portable import DB, Local, jlit, lit, pin
from portable_rc import rc
from qualify_rc2_linked import bridge, consent, established
from qualification_support import counts, expect_error
from seed import TARGET, publish, query, reviewed_demo


def as_owner(lab, item, sql):
    env = {**lab.base, "PGHOST": "127.0.0.1", "PGPORT": str(lab.port), "PGDATABASE": DB,
           "PGUSER": item[3], "PGPASSWORD": item[4]}
    return subprocess.run([lab.pg / "psql", "-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1"],
                          input=sql, env=env, text=True, capture_output=True, timeout=15)


def account_marker(lab, name, participant):
    assert query(lab, "new_account", "setup", lit(name), lit(participant)) == "t"


def command(lab, prior, suffix, group, new_holder, extra_atoms=()):
    original, _, head = prior[5:]
    total = original["allocations"][next(iter(original["allocations"]))]
    q = {k: original[k] for k in ("effect_id", "frame_id", "policy_id", "scope")}
    q.update(
        quote_id=f"fixture:publication-link-quote-{suffix}", revision=f"r-{suffix}", operation="correction",
        baseline=total, successor=total, delta="0/1", before_state=head["semantic_head"],
        after_state=pin(["linked ownership correction", suffix]), atoms=sorted(head["atoms"] + list(extra_atoms)),
        supported_atoms=head["atoms"], prior_quote_id=original["quote_id"],
        purpose="fictional-nonposting", source="independent-typed-arithmetic-controls",
    )
    c = {**original, **{k: q[k] for k in ("revision", "operation", "quote_id")},
         "command_id": f"fixture:publication-link-command-{suffix}", "quote_sha256": pin(q),
         "expected_predecessor": original["command_id"], "domain_transition_id": group,
         "allocations": {new_holder: total}}
    assert lab.query(rc("qualify_quote", jlit(q)), role="qualification") == "t"
    return c


def plan(first, second, key, commands, predecessors=()):
    left, right = sorted("effect:" + item[2] for item in (first, second))
    return {
        "version": "lts-fictional-connected-closure-v1", "id": key,
        "domain_heads": {item[0]: {"head": None, "support": None, "scopes": {item[1]: None}} for item in (first, second)},
        "works": {}, "effects": {item[2]: item[7] for item in (first, second)},
        "edges": [{"left": left, "right": right, "kind": "checked-prerequisite",
                   "evidence": pin(["one documented dependency and separately valued exact mathematical effects"])}],
        "resolutions": [], "previous": list(predecessors), "evidence": pin(["two domains", key]),
        "completeness": "complete-finite", "disposition": "separate-effects", "commands": commands,
    }


def authorize_link(lab, link):
    assert lab.query(bridge("qualify", jlit(link)), role="qualification") == "t"
    assert lab.query(bridge("authorize", jlit(link)), role="authority") == "t"
    return bridge("commit_link", jlit(link))


def exercise(pg):
    with Local(pg) as lab:
        read = install_reader(lab)
        first = established(lab, "alpha", "7/3")
        second = established(lab, "beta", "5/7")
        when = datetime.now(timezone.utc) - timedelta(minutes=5)
        first_receipt = "fictional-link-alpha"
        second_receipt = "fictional-link-beta"
        for item, name in [(first, "alpha"), (second, "beta")]:
            original_holder = next(iter(item[5]["allocations"]))
            account_marker(lab, f"fixture-{name}", original_holder)
            revised = f"fixture:new-linked-holder-{name}"
            assert lab.query(rc("new_person", lit(revised)), role="setup") == "t"
            account_marker(lab, f"fixture-{name}-revised", revised)
        original = first[5]["command_id"]
        old_journal = {"effect": first[2], "head": original, "visibility": 0}
        args = (lit(first[2]), lit(original), "0")
        assert lab.query(rc("approve_projection", *args), role="authority") == "t"
        assert json.loads(lab.query(rc("project", *args), role="projection"))["collective_exact"] == "7/3"
        v1 = reviewed_demo(first_receipt, "Fictional linked alpha reference",
                           (("fixture-alpha", "Original participant"),), "Fictional alpha support reviewed.",
                           "Original fictional attribution.", old_journal, when, relation="independent")
        publish(lab, v1, 0)
        assert read.read("economic", first_receipt, 1, None)["fictionalAccrual"]["amount"] == "7/3"

        clash = "fixture:publication-link-reservation-conflict"
        conflicting = command(lab, first, "clash", clash, "fixture:new-linked-holder-alpha", second[7]["atoms"])
        assert lab.query(rc("approve", jlit(conflicting)), role="authority") == "t"
        conflicting_link = plan(first, second, clash, [conflicting])
        sql = authorize_link(lab, conflicting_link)
        for owner in (first, second):
            consent(lab, owner, conflicting_link)
        expect_error(lab.outcome(sql, role="writer"), "exact atom already reserved")
        assert counts(lab) == "2|2|2"

        transition = "fixture:publication-linked-two-domain"
        alpha = command(lab, first, "alpha", transition, "fixture:new-linked-holder-alpha")
        beta = command(lab, second, "beta", transition, "fixture:new-linked-holder-beta")
        link = plan(first, second, transition, [alpha, beta])
        sql = authorize_link(lab, link)
        assert lab.query(rc("approve", jlit(alpha)), role="authority") == "t"
        consent(lab, first, link)
        expect_error(lab.outcome(sql, role="writer"), "missing exact domain approval")
        consent(lab, second, link)
        expect_error(lab.outcome(sql, role="writer"), "exact independent accounting approval unavailable")
        assert counts(lab) == "2|2|2"
        assert lab.query(rc("approve", jlit(beta)), role="authority") == "t"
        closed = json.loads(lab.query(sql, role="writer"))
        assert closed["economicCommands"] == 2 and not closed["posting"] and closed["officialPoints"] is None
        assert counts(lab) == "4|6|2"
        assert read.read("receipt", first_receipt, 1, None)["status"] == "stale"

        expiry = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
        release = "fixture:separate-linked-publication"
        release_sql = statement("release_group", lit(release), lit(transition), lit(expiry) + "::timestamptz")
        linked_receipt = {**v1, "journal": {
            "effect": first[2], "head": alpha["command_id"], "visibility": 0,
            "transition": transition, "release": release,
        }}
        digest = query(lab, "qualify", "qualification", jlit(linked_receipt))
        expect_error(lab.outcome(statement("publish", lit(first_receipt), "1", lit(digest),
                                         "clock_timestamp()+interval '1 hour'"), role="authority"),
                     "current economic publication required")
        for index, owner in enumerate((first, second)):
            owner_sql = statement("consent_group", lit(release), lit(transition), lit(owner[0]), lit(expiry) + "::timestamptz")
            assert as_owner(lab, (second, first)[index], owner_sql).stdout.strip() == ""
            result = as_owner(lab, owner, owner_sql)
            assert result.returncode == 0 and result.stdout.strip() == "t", result.stderr
            if index == 0:
                expect_error(lab.outcome(release_sql, role="authority"), "missing exact linked publication consent")
        assert lab.query(release_sql, role="authority") == "t"
        assert read.read("receipt", first_receipt, 1, None)["status"] == "stale"
        publish(lab, {**linked_receipt, "attribution": [{"handle": "fixture-alpha-revised", "label": "Corrected participant"}]}, 1)
        v2 = reviewed_demo(second_receipt, "Fictional linked beta reference",
                           (("fixture-beta-revised", "Corrected participant"),), "Fictional beta support reviewed.",
                           "Fictional correction within beta's own exact reference frame.", {
                               **linked_receipt["journal"], "effect": second[2], "head": beta["command_id"],
                           }, when, relation="independent")
        publish(lab, v2, 0)
        former = read.read("contributor", "fixture-alpha", 1, None)["records"][0]
        assert former["fictionalAccrual"]["allocation"] == []
        assert any(c["type"] == "attribution" and c["role"]["handle"] == "fixture-alpha" for c in former["changes"])
        assert any(c["type"] == "allocation" and c["delta"] == "-7/3" for c in former["changes"])
        read_page = read.read("problem", TARGET, 1, None)
        assert read_page["next"] and read_page["records"][0]["fictionalAccrual"]["amount"] == "7/3"
        next_page = read.read("problem", TARGET, 1, read_page["next"])
        assert next_page["records"][0]["fictionalAccrual"]["amount"] == "5/7"
        assert next_page["cutoff"] == read_page["cutoff"]
        assert lab.query(rc("read_effect", lit(first[2])), role="reader") == '{"serve_status": "linked_group_hold"}'
        assert json.loads(lab.query(sql, role="writer"))["replay"] and counts(lab) == "4|6|2"

        revoke = statement("withdraw_group", lit(release), lit(second[0]))
        assert as_owner(lab, first, revoke).stdout.strip() == ""
        withdrawn = as_owner(lab, second, revoke)
        assert withdrawn.returncode == 0 and withdrawn.stdout.strip() == "t", withdrawn.stderr
        for receipt in (first_receipt, second_receipt):
            for scope in ("receipt", "economic"):
                body = read.read(scope, receipt, 1, None)
                assert body["status"] == "withdrawn" and "records" not in body and "fictionalAccrual" not in body
        assert read.read("problem", TARGET, 1, read_page["next"])["status"] == "withdrawn"
        assert counts(lab) == "4|6|2" and json.loads(lab.query(bridge("current", lit("effect:" + first[2])), role="reader"))[
            "status"] == "fictional-current"
        return {"postgres": lab.version, "exact_separate_amounts": ["7/3", "5/7"], "group_total": None,
                "linked_publication_consents": 2, "independent_economic_approval": True, "old_stale_receipt": True,
                "roles_retained_in_history": True, "atomic_rollback_on_reserved_overlap": True,
                "one_owner_refusal": True, "atomic_rollback_on_missing_second_command_approval": True,
                "owner_revocation_clears_both": True, "journal_commands_legs_reservations": counts(lab), "posting": False}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--pg-bin", required=True, type=Path)
    print(json.dumps(exercise(cli.parse_args().pg_bin), indent=2, sort_keys=True))
