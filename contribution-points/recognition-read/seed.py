"""Small fixed fictional lifecycle for the ordinary local native catalogue."""
from datetime import datetime, timedelta, timezone
import json

from portable import jlit, lit, pin
from portable_rc import rc, require

TARGET = "Erdos165.erdos_165"
BOOKED = "fictional-exact-support"
UNPRICED = "fictional-unpriced-support"
PEOPLE = ("fixture-author", "fixture-former", "fixture-reviewer")
EFFECT = "fixture:recognition-reviewed-effect"
FRAME = "fixture:recognition-frame"
POLICY = "fixture:recognition-proposed-policy"
SCOPE = "fixture:recognition-ordinary-scope"
OWNER = "fixture:recognition-accounting-owner"
ATOMS = sorted(pin(["recognition exact scripted premise", i]) for i in range(2))


def query(lab, function, role, *args):
    return lab.query("select recognition_read." + function + "(" + ",".join(args) + ");", role=role)


def reviewed_demo(receipt, title, roles, support, reason, journal=None, occurrence=None, *, relation):
    target_reference = {
        "url": "https://wiki.lefttosolve.com/d/Erdos165.erdos_165",
        "label": "Catalogue problem used as the fictional example target",
        "version": "Private review fixture",
    }
    when = occurrence or datetime.now(timezone.utc) - timedelta(minutes=5)
    return {
        "kind": "fictional-recognition-review/v1", "id": receipt, "title": title, "target": TARGET,
        "occurrence": when.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "mathematicalSupport": support, "recognition": "recognized",
        "additionalBenefit": "Distinct support in the controlled example.",
        "evidence": target_reference,
        "attribution": [{"handle": handle, "label": label} for handle, label in roles],
        "support": [{
            "title": title, "detail": support,
            "relation": relation, "status": "checked",
            "evidence": target_reference,
        }],
        "journal": journal, "reason": reason,
    }


def publish(lab, v, previous, expires="clock_timestamp()+interval '8 hours'"):
    digest = query(lab, "qualify", "qualification", jlit(v))
    require(query(lab, "publish", "authority", lit(v["id"]), str(previous), lit(digest), expires) == "t",
            "separate exact public recognition approval")
    return digest


def book(lab, revision, operation, baseline, successor, delta, allocations, old_command=None, old_quote=None,
         status="accrued", supported=ATOMS):
    quote = {
        "quote_id": f"fixture:recognition-quote-{revision}", "effect_id": EFFECT,
        "frame_id": FRAME, "policy_id": POLICY, "scope": SCOPE,
        "revision": f"r{revision}", "operation": operation, "baseline": baseline, "successor": successor,
        "delta": delta, "before_state": old_quote and old_quote["after_state"],
        "after_state": pin(["recognition scripted premise after revision", revision]),
        "atoms": ATOMS, "supported_atoms": supported, "prior_quote_id": old_quote and old_quote["quote_id"],
        "purpose": "fictional-nonposting", "source": "independent-typed-arithmetic-controls",
    }
    command = {k: quote[k] for k in ("effect_id", "frame_id", "policy_id", "scope", "revision", "quote_id", "operation")}
    command.update(
        command_id=f"fixture:recognition-command-{revision}", owner_authority=OWNER,
        allocation_authority="fixture:recognition-allocation-owner", quote_sha256=pin(quote),
        expected_predecessor=old_command and old_command["command_id"],
        allocations={f"fixture:{handle}": value for handle, value in allocations.items()},
        support_status=status,
    )
    require(lab.query(rc("qualify_quote", jlit(quote)), role="qualification") == "t", "typed fictional quote")
    require(lab.query(rc("approve", jlit(command)), role="authority") == "t", "exact accounting approval")
    result = json.loads(lab.query(rc("apply", jlit(command)), role="writer"))
    require(result["posted"] is False and result["official_points"] is None and result["collective_exact"] == successor,
            "fictional exact accrual")
    return command, quote, result


def authorize_journal(lab, command, visibility=0):
    head = command["command_id"]
    args = (lit(EFFECT), lit(head), str(visibility))
    require(lab.query(rc("approve_projection", *args), role="authority") == "t", "separate exact economic publication")
    require(json.loads(lab.query(rc("project", *args), role="projection"))["posted"] is False, "nonposting projection")
    return {"effect": EFFECT, "head": head, "visibility": visibility}


def seed_demo(lab):
    for handle in PEOPLE:
        person = f"fixture:{handle}"
        require(lab.query(rc("new_person", lit(person)), role="setup") == "t", "immutable enrolled fictional participant")
        require(query(lab, "new_account", "setup", lit(handle), lit(person)) == "t", "fictional public identity enrollment")
    require(lab.query(rc("enroll_effect", *map(lit, (EFFECT, FRAME, POLICY, SCOPE, OWNER)),
                         "array[" + ",".join(map(lit, ATOMS)) + "]::text[]"), role="setup") == "t",
            "isolated original economic effect")
    when = datetime.now(timezone.utc) - timedelta(minutes=5)
    original, old_quote, _ = book(lab, 1, "establish", "0/1", "7/3", "7/3",
                                   {"fixture-author": "5/3", "fixture-former": "2/3"})
    v1 = reviewed_demo(BOOKED, "Fictional exact support example", (("fixture-author", "Author"),
                       ("fixture-former", "Reviewer")), "Two support paths checked in the local fictional control.",
                       "First independently reviewed attribution and allocation.", authorize_journal(lab, original), when, relation="alternative")
    publish(lab, v1, 0)
    current, quote, receipt = book(lab, 2, "correction", "7/3", "7/3", "0/1",
                                    {"fixture-author": "5/3", "fixture-reviewer": "2/3"}, original, old_quote)
    v2 = reviewed_demo(BOOKED, "Fictional exact support example", (("fixture-author", "Author"),
                       ("fixture-reviewer", "Reviewer")), "Two support paths checked in the local fictional control.",
                       "The fictional review corrected the recipient and reviewer on the original receipt.",
                       authorize_journal(lab, current), when, relation="alternative")
    publish(lab, v2, 1)
    unpriced = reviewed_demo(UNPRICED, "Fictional independently checked prerequisite",
                             (("fixture-author", "Formalizer"), ("fixture-former", "Prior reviewer")),
                             "The prerequisite passed the fictional control and has no valuation.",
                             "Fictional mathematics reviewed independently of valuation.", occurrence=when, relation="prerequisite")
    publish(lab, unpriced, 0)
    # A factual attribution correction alone removes the old role. It touches no economic table.
    publish(lab, {**unpriced, "attribution": [{"handle": "fixture-author", "label": "Formalizer"}],
                  "reason": "The fictional reviewer role was corrected independently of accounting."}, 1)
    return current, quote, receipt, v2, unpriced
