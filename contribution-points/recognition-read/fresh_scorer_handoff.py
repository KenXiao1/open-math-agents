"""Consume separately approved exact fictional scorer bytes in an owned PG16.16 lab."""
import argparse
from fractions import Fraction
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import stat
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from portable import HOME, Local, jlit, lit, pin, raw
from portable_rc import install, rc

MAX_PORTFOLIO = 6_000_000
HEX = re.compile(r"[0-9a-f]{64}")
SCOPE = re.compile(r"fictional:rc:[a-z0-9][a-z0-9:-]{0,80}")
HANDLE = re.compile(r"(?:fixture|fictional)-[a-z0-9][a-z0-9-]*")
EXACT = re.compile(r"(?:0|-?[1-9][0-9]{0,35})/[1-9][0-9]{0,35}")
NO_AUTHORITY = ("officialPoints", "valuation_authority", "allocation_authority", "booking_authority", "publication_authority")


def need(test, message):
    if not test:
        raise ValueError(message)


def matches(pattern, value):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def pairs(items):
    result = dict(items)
    need(len(result) == len(items), "duplicate JSON member")
    return result


def read(path, budget):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as file:
        meta = os.fstat(file.fileno())
        need(stat.S_ISREG(meta.st_mode) and 0 < meta.st_size <= budget, "expected a bounded regular detached file")
        data = file.read(budget + 1)
    need(len(data) == meta.st_size, "detached file changed during read")
    value = json.loads(data.decode("ascii"), object_pairs_hook=pairs, parse_constant=lambda v: need(False, "nonfinite JSON value"))
    return value, sha256(data).hexdigest()


def exact(value):
    need(matches(EXACT, value), "invalid exact amount")
    fraction = Fraction(value)
    need(value == f"{fraction.numerator}/{fraction.denominator}", "unreduced exact amount")
    return fraction


def no_authority(value):
    return (
        value.get("realm") == "fictional-only" and value.get("posting") is False
        and all(key in value and value[key] is None for key in NO_AUTHORITY)
    )


def roster(values):
    need(isinstance(values, list) and len(values) <= 64 and all(matches(HEX, item) for item in values),
         "invalid finite semantic atom roster")
    need(values == sorted(set(values)), "semantic atom roster is not canonical")
    return set(values)


def commands(scorer, plan, plan_digest, scorer_digest, capsule_digest):
    keys = {"profile", "source_entry", "capsule_sha256", "portfolio_sha256", "source_head", "quotes"}
    need(type(plan) is dict and set(plan) == keys and plan["profile"] == "lts.reviewed-fictional-scorer-handoff/1"
         and plan["source_entry"] in ("category-case", "operator-score"), "unrecognized separately reviewed allocation plan")
    need((plan["portfolio_sha256"], plan["capsule_sha256"]) == (scorer_digest, capsule_digest),
         "scorer or source capsule byte pin does not match the reviewed allocation plan")
    need(type(scorer) is dict and scorer.get("status") == "SUPPORTED-FICTIONAL-PORTFOLIO"
         and no_authority(scorer) and all(scorer.get(key) is True for key in
             ("recognized", "source_complete", "restaging_only", "consumption_requires_reauthorization"))
         and scorer.get("unpriced") is False and scorer.get("historical") is False
         and scorer.get("receipt_authority", False) is None
         and matches(SCOPE, scorer.get("scope")) and matches(HEX, scorer.get("frame_id"))
         and matches(HEX, scorer.get("source_head")) and scorer["source_head"] == plan["source_head"],
         "review requires a complete, supported, nonposting fictional portfolio at the exact source cut")
    if plan["source_entry"] == "category-case":
        need(matches(re.compile(r"[A-F][0-9]{2}"), scorer.get("category")), "category-case output is missing its category")
    approved, quotes = plan["quotes"], scorer.get("quotes")
    need(isinstance(approved, list) and isinstance(quotes, list) and len(approved) == len(quotes)
         and 1 <= len(quotes) <= 16, "every quote in one bounded portfolio requires separate exact review")
    plans = []
    previous = None
    prior_atoms = set()
    for quote, approval in zip(quotes, approved):
        need(type(quote) is dict and type(approval) is dict and set(approval) == {
            "quote_id", "allocations", "operation", "support_status",
        }, "invalid exact reviewed quote command")
        authored = {key: value for key, value in quote.items() if key != "quote_id"}
        need(quote.get("quote_id") == sha256(b"lts.scoring-rc/1\0exact-derived-nonposting-quote\0" + raw(authored)).hexdigest()
             and approval["quote_id"] == quote["quote_id"] and no_authority(quote)
             and quote.get("profile") == "lts.nonposting-valued-effect/1"
             and (quote.get("scope"), quote.get("frame_id")) == (scorer["scope"], scorer["frame_id"])
             and all(matches(HEX, quote.get(k)) for k in ("effect_id", "policy_id", "after_state", "evidence_cut"))
             and type(quote.get("revision")) is str and "prior_quote_id" in quote, "not the exact reviewed canonical scorer quote")
        before, after = exact(quote.get("baseline")), exact(quote.get("successor"))
        need(before >= 0 and after >= 0 and after - before == exact(quote.get("delta")), "unconserved exact quote")
        atoms, supported = roster(quote.get("atoms")), roster(quote.get("supported_atoms"))
        need(prior_atoms <= atoms and supported <= atoms and (after == 0 or bool(supported)), "missing exact live support or reserved atom")
        need(
            (previous is None and quote["prior_quote_id"] is None and before == 0 and quote["operation"] == "establish")
            or (previous is not None and
                (quote["effect_id"], quote["policy_id"], quote["prior_quote_id"], quote["before_state"], quote["baseline"])
                == (previous["effect_id"], previous["policy_id"], previous["quote_id"], previous["after_state"], previous["successor"])),
            "quote chain does not bind the same effect and predecessor",
        )
        allocations = approval["allocations"]
        need(type(allocations) is dict and len(allocations) <= 16 and
             all(matches(HANDLE, handle) and len(handle) <= 39 for handle in allocations), "invalid bounded fictional participants")
        shares = [exact(value) for value in allocations.values()]
        need(all(value > 0 for value in shares) and sum(shares) == after, "reviewed participant shares do not conserve the exact total")
        operation, status = approval["operation"], approval["support_status"]
        need(operation in ("establish", "grow", "correction", "withdraw", "restate", "restatement", "reaffirm")
             and status in ("accrued", "partial", "withdrawn", "reaffirmed")
             and (operation == quote["operation"] or (operation, quote["operation"]) in
                 (("correction", "reaffirm"), ("reaffirm", "restate"), ("reaffirm", "restatement"))),
             "reviewed financial operation is incompatible with the scorer quote")
        command = {k: quote[k] for k in ("effect_id", "frame_id", "policy_id", "scope", "revision", "quote_id")}
        command.update(command_id="fixture:scorer-handoff-" + pin([plan_digest, quote["quote_id"]]),
                       operation=operation, quote_sha256=pin(quote), owner_authority="fixture:scorer-handoff-owner",
                       allocation_authority="fixture:scorer-handoff-review", expected_predecessor=plans[-1][1]["command_id"] if plans else None,
                       support_status=status, allocations={"fixture:" + handle: amount for handle, amount in allocations.items()})
        plans.append((quote, command))
        previous, prior_atoms = quote, atoms
    return plans


def participants(plans):
    return {person for _, command in plans for person in command["allocations"]}


def apply_in_lab(lab, plans, *, people=None):
    first, command = plans[0]
    if people is None:
        people = set()
    for participant in sorted(participants(plans) - people):
        need(lab.query(rc("new_person", lit(participant)), role="setup") == "t", "fictional participant enrollment refused")
        people.add(participant)
    keys = [lit(first[k]) for k in ("effect_id", "frame_id", "policy_id", "scope")]
    atoms = "array[" + ",".join(lit(i) for i in first["atoms"]) + "]::text[]"
    need(lab.query(rc("enroll_effect", *keys, lit(command["owner_authority"]), atoms), role="setup") == "t",
         "fictional effect enrollment refused")
    for quote, command in plans:
        need(lab.query(rc("qualify_quote", jlit(quote)), role="qualification") == "t", "qualified exact quote refused")
        need(lab.query(rc("approve", jlit(command)), role="authority") == "t", "independent exact command approval refused")
    receipts = []
    # The isolated lab is discarded on any refusal. Publish only after every approved revision commits.
    for quote, command in plans:
        receipt = json.loads(lab.query(rc("apply", jlit(command)), role="writer"))
        need(receipt["posted"] is False and receipt["official_points"] is None
             and receipt["collective_exact"] == quote["successor"], "unexpected exact fictional receipt")
        receipts.append(receipt)
    args = (lit(command["effect_id"]), lit(command["command_id"]), "0")
    need(lab.query(rc("approve_projection", *args), role="authority") == "t", "independent exact publication refused")
    projected = json.loads(lab.query(rc("project", *args), role="projection"))
    observed = json.loads(lab.query(rc("read_effect", lit(command["effect_id"]), lit(command["revision"])), role="reader"))
    need(projected == observed and observed["collective_exact"] == receipts[-1]["collective_exact"]
         and observed["posted"] is False and observed["genuine_earned"] is None, "exact read certificate mismatch")
    return {"postgres": lab.version, "receipts": receipts, "journal_projection": observed}


def execute(pg, plans):
    with Local(pg) as lab:
        install(lab)
        return apply_in_lab(lab, plans)


def load_reviewed_portfolio(portfolio_path, allocation_plan_path, expected_sha):
    plan, plan_sha = read(allocation_plan_path, 128_000)
    need(matches(HEX, expected_sha) and plan_sha == expected_sha, "external reviewed allocation-plan SHA-256 mismatch")
    scorer, scorer_sha = read(portfolio_path, MAX_PORTFOLIO)
    capsule_sha = sha256((HOME / "RC-CAPSULE.json").read_bytes()).hexdigest()
    plans = commands(scorer, plan, plan_sha, scorer_sha, capsule_sha)
    return plans, {"portfolio_sha256": scorer_sha, "plan_sha256": plan_sha,
                   "capsule_sha256": capsule_sha, "source_entry": plan["source_entry"]}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--portfolio", required=True, type=Path)
    cli.add_argument("--allocation-plan", required=True, type=Path)
    cli.add_argument("--plan-sha256", required=True)
    cli.add_argument("--pg-bin", type=Path)
    cli.add_argument("--verify-only", action="store_true")
    args = cli.parse_args()
    if not args.pg_bin and not args.verify_only:
        cli.error("--pg-bin is required to exercise the exact disposable accounting path")
    try:
        plans, source = load_reviewed_portfolio(args.portfolio, args.allocation_plan, args.plan_sha256)
        outcome = {"profile": "lts.disposable-fictional-handoff/1", "posting": False, "officialPoints": None,
                   **source, "command_sha256": [pin(command) for _, command in plans],
                   "status": "verified-input-only" if args.verify_only else "consumed-reviewed-fictional-output"}
        if not args.verify_only:
            outcome.update(execute(args.pg_bin, plans))
        print(json.dumps(outcome, indent=2, sort_keys=True))
    except (OSError, ValueError, RuntimeError, TypeError, KeyError, RecursionError, IndexError) as exc:
        cli.exit(2, f"HOLD: {exc}\n")


if __name__ == "__main__":
    main()
