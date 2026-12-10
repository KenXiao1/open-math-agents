"""Load a separately approved fixed mixed-epoch demonstration into the native disposable lab."""
from hashlib import sha256
import json
import subprocess

from fresh_scorer_handoff import HANDLE, HEX, apply_in_lab, commands, matches, need, pairs, read
from portable import HOME, jlit, lit, pin
from portable_rc import boot_native, frozen, rc
from seed import publish, query

COMPLETION_CAPSULE = "baaa759f038246f066390967bb8761d4813442b11359bb51eb210c8ca536217e"
SOURCE = "qualification/derive-versioned-controls.mjs"
HISTORICAL = {"A01": "5/3", "F03": "5/4"}
SUCCESSOR = {
    "A01-versioned-equivalent": ("equivalent", "5/3", False),
    "A01-versioned-partial": ("partial-overlap", "5/3", False),
    "A01-versioned-residual": ("disjoint", "5/3", True),
    "A01-versioned-contradiction": ("incomparable", "5/3", False),
    "F03-versioned-equivalent": ("equivalent", "5/4", False),
    "F02-versioned-equivalent": ("equivalent", "3/2", False),
    "F03-versioned-distinct": ("different-subject", "5/4", True),
}


def document(text):
    need(type(text) is str and text.isascii() and len(text) <= 120_000, "invalid detached mixed source document")
    return json.loads(text, object_pairs_hook=pairs), sha256(text.encode("ascii")).hexdigest()


def reviewed_entries(plan, capsule):
    for source in (SOURCE, "scoring-completion-rc/scoring/versioned-effects.mjs", "scoring-completion-rc/scoring/versioned-cases.mjs"):
        frozen(source)
    raw = subprocess.check_output(["node", str(HOME / SOURCE)], timeout=8)
    need(len(raw) <= 40_000, "unexpected versioned observation output")
    typed = json.loads(raw, object_pairs_hook=pairs)
    expected_names = [*HISTORICAL, *SUCCESSOR]
    need(type(plan["cases"]) is list and len(plan["cases"]) == len(expected_names), "incomplete mixed-product case census")
    for item, name in zip(plan["cases"], expected_names):
        need(type(item) is dict and set(item) == {"case", "portfolio", "allocation", "record"} and item["case"] == name,
             "wrong mixed-product case order or shape")
        historical = name in HISTORICAL
        category = name[:3]
        portfolio, portfolio_sha = document(item["portfolio"])
        approval, approval_sha = document(item["allocation"])
        plans = commands(portfolio, approval, approval_sha, portfolio_sha, COMPLETION_CAPSULE if historical else capsule)
        entry = typed["earlier"][category] if historical else typed["later"][name]["later"]
        if historical:
            expected_value, permitted = HISTORICAL[name], True
        else:
            relation, expected_value, permitted = SUCCESSOR[name]
            need(typed["later"][name]["relation"] == relation, "reviewed semantic relation changed")
        quote = plans[0][0]
        atoms = sorted({entry["atom"]} | ({entry["reservation"]} if entry["reservation"] else set()))
        need(len(plans) == 1 and portfolio["category"] == category and quote["scope"] == "fictional:rc:completion-" + name.lower()
             and quote["atoms"] == atoms and quote["supported_atoms"] == [entry["atom"]] and quote["successor"] == expected_value
             and quote["policy_version"] == "category-additive-marginal-v" + ("1" if historical else "2"),
             "guarded output does not match the reviewed observation and policy")
        record = item["record"]
        need(type(record) is dict and "journal" not in record and record.get("recognition") == "recognized"
             and type(record.get("attribution")) is list and len(record["attribution"]) <= 20
             and all(type(role) is dict and matches(HANDLE, role.get("handle")) and len(role["handle"]) <= 39
                     for role in record["attribution"]), "invalid independently reviewed mixed-product recognition")
        yield historical, name, permitted, plans, record, {atom: entry for atom in atoms}


def load_product(plan_file, expected_sha):
    plan, digest = read(plan_file, 1_500_000)
    capsule = sha256((HOME / "RC-CAPSULE.json").read_bytes()).hexdigest()
    need(matches(HEX, expected_sha) and digest == expected_sha
         and type(plan) is dict and set(plan) == {"profile", "capsule_sha256", "cases"}
         and plan["profile"] == "lts.reviewed-fictional-reservation-product/1"
         and plan["capsule_sha256"] == capsule, "exact independent mixed-product approval required")
    entries = list(reviewed_entries(plan, capsule))
    need(len({entry[4]["id"] for entry in entries}) == len(entries), "duplicate mixed-product recognition receipt")
    return entries


def publish_record(lab, record, journal, people, accounts, allocated):
    attributed = {"fixture:" + role["handle"] for role in record["attribution"]}
    for person in sorted(attributed - people):
        need(lab.query(rc("new_person", lit(person)), role="setup") == "t", "fictional role identity enrollment refused")
        people.add(person)
    for person in sorted((allocated | attributed) - accounts):
        need(query(lab, "new_account", "setup", lit(person.removeprefix("fixture:")), lit(person)) == "t",
             "fictional account enrollment refused")
        accounts.add(person)
    publish(lab, {**record, "journal": journal}, 0)


def apply_product(lab, entries):
    domain, scope, work, legacy_people = boot_native(lab)
    protected = lab.read(domain, scope, legacy_people[0])
    people, accounts, original, representations, records = set(), set(), {}, {}, []
    for historical, name, permitted, plans, record, mapping in entries:
        for atom, evidence in mapping.items():
            representation = dict(atom=atom, components=evidence["components"], evidence=evidence["evidence"])
            prior = representations.setdefault(atom, representation)
            need(prior["components"] == representation["components"], "conflicting versioned coverage for one raw reservation")
        if historical:
            original[name] = apply_in_lab(lab, plans, people=people)["journal_projection"]

    inventory = json.loads(lab.query("""select jsonb_agg(jsonb_build_object('atom',atom,'lane',lane,'owner',canonical_owner)
        order by atom collate "C") from scoringrc.atom_interlock;""", role="admin"))
    expected = {(q["effect_id"], atom) for historical, _, _, plans, _, _ in entries if historical for q, _ in plans for atom in q["atoms"]}
    need({(row["owner"], row["atom"]) for row in inventory if row["lane"] == "exact-rc"} == expected,
         "independently reviewed original epoch census is incomplete")
    for row in inventory:
        if row["lane"] == "integer-v5":
            need(row["owner"] == work and row["atom"] not in representations, "unexpected inherited integer reservation")
            atom = row["atom"]
            proof = pin(["independent fixed preserved integer atom", domain, scope, work, atom])
            representations[atom] = dict(atom=atom, components=[proof], evidence=proof)

    lab.query(frozen("sql/mixed-reservations.sql"), role="admin")
    packet = dict(id="fixture:reviewed-versioned-product", predecessor=None, census=inventory,
                  representations=[representations[atom] for atom in sorted(representations)])
    args = jlit(packet)
    need(lab.query(rc("qualify_reservations", args), role="qualification") == "t"
         and lab.query(rc("approve_reservations", args), role="authority") == "t", "independent epoch cut approval refused")
    cut = json.loads(lab.query(rc("reconcile_reservations", args), role="writer"))
    need(cut["posting"] is False and cut["seq"] == 1, "unexpected stable reservation cut")

    for historical, name, permitted, plans, record, _ in entries:
        projection = original[name] if historical else None
        if not historical:
            if permitted:
                projection = apply_in_lab(lab, plans, people=people)["journal_projection"]
            else:
                try:
                    apply_in_lab(lab, plans, people=people)
                except RuntimeError as exc:
                    need("stable coverage already reserved" in str(exc), "the cross-epoch refusal did not come from shared coverage")
                else:
                    raise RuntimeError("intersecting proposed value was booked twice")
        journal, allocated = None, set()
        if projection is not None:
            need(projection["posted"] is False and projection["genuine_earned"] is None, "outside the fictional journal")
            journal = {"effect": projection["effect_id"], "head": projection["head"], "visibility": projection["visibility_revision"]}
            allocated = set(plans[-1][1]["allocations"])
        publish_record(lab, record, journal, people, accounts, allocated)
        records.append(dict(case=name, receipt=record["id"], target=record["target"],
                            value=projection["collective_exact"] if projection else None))
    for name, old in original.items():
        current = lab.query(rc("read_effect", lit(old["effect_id"]), lit(old["revision"])), role="reader")
        need(json.loads(current) == old, "mixed product changed a prior exact projection")
    need(lab.read(domain, scope, legacy_people[0]) == protected, "protected integer journal changed")
    return dict(cut=cut, cases=records, posting=False)
