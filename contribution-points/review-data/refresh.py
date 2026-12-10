"""Compile reviewed, partial historical evidence into a disposable read-only dataset."""

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

INPUTS = ("coverage", "population", "research", "cohort", "diagnostic", "diagnostic_review")
CUTOFFS = ("contiguousCoverageThrough", "lastSuccessfulGenuineRefreshAt",
           "scoringCompleteThrough", "accountingCompleteThrough")
POLICY = {"candidate": "category-additive-marginal-v2",
          "challenger": "category-nonlinear-challenger-v2", "applied": False}
COUNTS = ("pages", "observations", "datedObservations", "undatedObservations")


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def unique_fields(pairs):
    result = dict(pairs)
    require(len(pairs) == len(result), "duplicate JSON field")
    return result


def exact_json(path, digest):
    require(isinstance(digest, str) and re.fullmatch(r"[a-f0-9]{64}", digest), "invalid commitment")
    with path.open("rb") as handle:
        data = handle.read(1_048_577)
    require(len(data) <= 1_048_576, f"{path.name} exceeds input limit")
    require(sha256(data).hexdigest() == digest, f"{path.name} differs from its approved digest")
    return json.loads(data, object_pairs_hook=unique_fields)


def encode(value):
    return (json.dumps(value, indent=2, sort_keys=True, allow_nan=False) + "\n").encode("utf-8")


def records_by_identity(rows, identity):
    records = {}
    for row in rows:
        key = identity(row)
        if key in records:
            require(encode(records[key]) == encode(row), "conflicting bytes for a repeated record identity")
        else:
            records[key] = row
    return records


def clock(value):
    require(isinstance(value, str) and re.fullmatch(r"20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z", value),
            "clock is not an explicit UTC instant")
    pattern = "%Y-%m-%dT%H:%M:%S.%fZ" if "." in value else "%Y-%m-%dT%H:%M:%SZ"
    return datetime.strptime(value, pattern).replace(tzinfo=timezone.utc)


def reconcile_archive_clocks(archive, lanes, shadow, reviewed_population):
    starts, ends, known = [], [], []
    for lane in lanes:
        lane_id = lane["id"]
        reviewed = shadow["lanes"][lane_id]
        population = reviewed_population[lane_id]
        start, end = lane["firstReportedEventAt"], lane["lastReportedEventAt"]
        event_range = []
        if lane["datedObservations"]:
            event_range = [clock(start), clock(end)]
            require(event_range[0] <= event_range[1], f"{lane_id} reported event range is inverted")
            starts.append(event_range[0])
            ends.append(event_range[1])
        else:
            require(start is end is None, f"{lane_id} undated observations have a reported event range")
        known_range = [clock(value) for value in reviewed["knownRange"]]
        known_end = clock(lane["latestArchivedKnownAt"])
        require(event_range == [clock(value) for value in reviewed["reportedEventRange"]] and
                known_range == [clock(population["earliestArchivedKnownAt"]), known_end] and
                known_range[0] <= known_end and lane["undatedObservations"] == reviewed["undatedRows"] and
                lane["datedObservations"] + lane["undatedObservations"] == lane["observations"],
                f"{lane_id} chronology differs from independent lane evidence")
        known.append(known_end)
    require(starts and clock(archive["firstReportedEventAt"]) == min(starts) and
            clock(archive["lastReportedEventAt"]) == max(ends) and clock(archive["latestArchivedKnownAt"]) == max(known),
            "archive chronology differs from lane extrema")
    require(clock(archive["documentaryConfigurationAt"]) == clock(shadow["documentaryConfigurationCut"]["event"]),
            "documentary configuration clock differs from independently reviewed archive")


def cohort_summary(cohort, fixed):
    window = cohort["segment"]["window"]
    start, end = clock(window["start"]), clock(window["end"])
    require((window["start"], window["end"]) == (fixed["windowStartInclusive"], fixed["windowEndExclusive"]) and start < end,
            "cohort window and archive differ")
    rows = cohort["events"]
    events = records_by_identity(rows, lambda row: row["id"]).values()
    require(len(events) == fixed["observations"] and len({row["subject"] for row in events}) == fixed["selectedPrs"],
            "cohort population differs from the accepted result")
    members = set()
    kinds, time_buckets = Counter(), Counter()
    strict = 0
    collected = clock(fixed["retrospectiveCollectedAt"])
    for row in events:
        kinds[row["kind"]] += 1
        lo, hi = (clock(value) if value is not None else None
                  for value in (row["eventTime"]["lo"], row["eventTime"]["hi"]))
        require((lo is None or hi is None or lo <= hi) and clock(row["observedAt"]) == collected,
                "cohort source clock mismatch")
        if lo is None or hi is None or lo != hi:
            time_buckets["undatedOrUnresolved"] += 1
        else:
            time_buckets["preWindow" if lo < start else "inWindow" if lo < end else "afterWindow"] += 1
        if lo is not None and hi is not None and hi < end and collected < end and clock(row["availableTime"]["hi"]) < end:
            strict += 1
        if row["kind"] == "pr-revision":
            data = row["data"]
            members.add((row["subject"], data["head"], data["path"], data["blob"]))
    require(strict == fixed["strictAsKnownAdmitted"], "strict as-known cohort differs from the accepted result")
    return {"documentaryEventsByKind": kinds, "documentaryEventTimeBuckets": time_buckets,
            "exactDuplicateEventCopies": len(rows) - len(events), "distinctPublicRevisionMembers": len(members),
            "repeatedPublicRevisionMemberReferences": kinds["pr-revision"] - len(members),
            "verifiedOriginalReceipts": None, "officialCredit": None, "proposedPoints": None}


def compile_data(inputs, pins):
    coverage, population, replay, cohort, diagnostic, diagnostic_review = (inputs[name] for name in INPUTS)
    archive, fixed = coverage["archive"], coverage["fixedCohort"]
    shadow, research = replay["shadowCorpus"], replay["research"]
    require(coverage["schema"] == "lts-historical-coverage/1" and coverage["coverageStatus"] == "partial"
            and coverage["nonposting"] is True and all(coverage[key] is None for key in CUTOFFS)
            and "reviewData" not in coverage, "expected the original partial nonposting coverage manifest")
    require(population["verifiedCoverageManifestSha256"] == pins["coverage"] and
            population["missingPopulationDenominator"] is True and shadow["authoritativeSourcePopulation"] is None,
            "coverage lacks a matching partial archive reconciliation")
    require(all(population[key] == 0 for key in ("recognizedHistoricalEntitlementsEstablished",
                                                "genuineEconomicValuesComputed", "genuineCorrectionsAuthorized")),
            "archive asserts a historical economic outcome")
    require(shadow["authenticatedOriginalReceiptRows"] == shadow["authenticatedCheckerAttemptRows"] == 0 and
            shadow["rows"] == archive["observations"] == archive["uniqueObservationIds"] and
            shadow["pages"] == archive["pages"] and shadow["groups"] == archive["documentaryGroups"] and
            population["inputCommitments"]["corpusSha256"] == shadow["archiveSha256"] and
            population["deduplication"]["rawTransportRepeatsInNormalizedCorpus"] == 0,
            "archive and corroborating scope reconciliation disagree")
    lanes = coverage["lanes"]
    lane_counts = {lane["id"]: lane["observations"] for lane in lanes}
    require(len(lanes) == len(lane_counts) == archive["sourceLanes"] and
            lane_counts.keys() == shadow["lanes"].keys() == population["perLane"].keys() and
            all(lane["coverageStatus"] == "partial" and lane["contiguousCoverageThrough"] is None and
                lane["observations"] == shadow["lanes"][lane["id"]]["rows"] for lane in lanes) and
            all(sum(lane[key] for lane in lanes) == archive[key] for key in COUNTS), "lane reconciliation differs")
    reconcile_archive_clocks(archive, lanes, shadow, population["perLane"])
    require(coverage["priorityCase6"]["status"] == "hold" and coverage["priorityCase6"]["incumbentVerified"] is False and
            coverage["priorityCase6"]["closureReportedIncumbentLength"] != coverage["priorityCase6"]["laterSamePathLength"],
            "the original #6 comparator remains held")
    require(research["officialPoints"] is research["participantReviewValues"] is None and
            research["knownAsOfHistoricalCut"] is False, "expected retrospective rate-free research")
    cases = records_by_identity(research["cases"], lambda row: row["case"])
    comparisons = []
    for name, row in sorted(cases.items()):
        admitted = row["status"] == "RESEARCH_COMPARISON"
        reviewed_axes = row["typedAxes"]
        reviewed_comparison = admitted and isinstance(reviewed_axes, list) and bool(reviewed_axes)
        recorded_hold = row["status"] == "HOLD" and reviewed_axes is None
        require((reviewed_comparison or recorded_hold) and row["numericIndex"] is None,
                "expected an independently reviewed rate-free comparison or a hold")
        axes = [{key: axis[key] for key in ("unit", "before", "after", "orientedDelta")}
                for axis in (reviewed_axes or [])]
        comparisons.append({"case": name, "status": "unpriced" if admitted else "held", "axes": axes,
                            "officialCredit": None, "proposedPoints": None})
    require(diagnostic_review["resultSHA256"] == pins["diagnostic"] and
            diagnostic_review["checks"] == diagnostic_review["passed"] == len(diagnostic_review["details"]) and
            diagnostic_review["passed"] > 0 and all(row["pass"] is True for row in diagnostic_review["details"]) and
            diagnostic["corpusSha256"] == shadow["manifestSha256"] and diagnostic["scopeSha256"] == shadow["scopeSha256"] and
            diagnostic["coverage"]["bySource"] == lane_counts and diagnostic["coverage"]["pagesHashChecked"] == archive["pages"],
            "diagnostic scope or independent result differs")
    axes = diagnostic["axisCounts"]
    require(all(axes[key] == 0 for key in ("verifiedOriginalPriorities", "admittedHistoricalValuationPairs",
                                          "closedBeneficiaryInventories", "observedPostingActions")) and
            all(value is False or value is None for value in diagnostic["safety"].values()),
            "diagnostic asserts a historical economic action")
    supported = sum(row["status"] == "unpriced" for row in comparisons)
    review_data = {
        "freshness": "unestablished", "preferredRefreshHours": 6, "staleAfterHours": 24, "policy": POLICY,
        "populations": {"rateFreeComparisons": supported, "heldResearchComparisons": len(comparisons) - supported,
                        "conditionalDiagnosticFindings": axes["independentlyReviewedMathematicalClaims"],
                        "pricedContributions": 0},
    }
    unresolved = {"authoritativePopulation": None, "pendingContributions": None, "officialCreditPopulation": None}
    projection = {"schema": "lts-private-historical-review-data/1", "nonposting": True,
                  "inputs": pins, "cutoffs": {key: coverage[key] for key in CUTOFFS}, "reviewData": review_data,
                  "fixedCohort": cohort_summary(cohort, fixed), "researchComparisons": comparisons,
                  "diagnosticScope": {"selectedCases": axes["diagnosticCases"], "scopedFindings": axes["independentlyReviewedMathematicalClaims"]},
                  "unresolved": unresolved}
    revision = sha256(encode(projection)).hexdigest()
    projection["reviewData"] = {**review_data, "revision": revision}
    source_keys = ("schema", "nonposting", "coverageStatus", *CUTOFFS)
    output = {key: coverage[key] for key in source_keys}
    output["archive"] = {key: archive[key] for key in (*COUNTS, "sourceLanes", "uniqueObservationIds",
                         "documentaryGroups", "linkedPrNumbers", "firstReportedEventAt", "lastReportedEventAt",
                         "latestArchivedKnownAt", "documentaryConfigurationAt")}
    output["fixedCohort"] = {key: fixed[key] for key in ("selectedPrs", "observations", "windowStartInclusive",
                              "windowEndExclusive", "lastSelectableEventAt", "retrospectiveCollectedAt", "strictAsKnownAdmitted")}
    lane_keys = ("id", "coverageStatus", "contiguousCoverageThrough", *COUNTS, "firstReportedEventAt",
                 "lastReportedEventAt", "latestArchivedKnownAt")
    output["lanes"] = [{key: lane[key] for key in lane_keys} for lane in lanes]
    output["priorityCase6"] = {key: coverage["priorityCase6"][key] for key in ("status", "incumbentVerified",
                               "closureReportedOriginalLength", "closureReportedIncumbentLength", "laterSamePathLength")}
    output["reviewData"] = projection["reviewData"]
    return projection, output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pins", required=True, type=Path)
    parser.add_argument("--pins-sha256", required=True)
    parser.add_argument("--output", required=True, type=Path, help="New output directory under an existing private parent")
    for name in INPUTS:
        parser.add_argument("--" + name.replace("_", "-"), required=True, type=Path)
    args = parser.parse_args()
    try:
        pins = exact_json(args.pins, args.pins_sha256)
        require(set(pins) == set(INPUTS), "input commitment set is incomplete")
        inputs = {name: exact_json(getattr(args, name), pins[name]) for name in INPUTS}
        projection, coverage = compile_data(inputs, pins)
        require(not args.output.exists() and not args.output.is_symlink(), "output directory already exists")
        with TemporaryDirectory(prefix="review-data-", dir=args.output.parent) as temp:
            stage = Path(temp) / "data"
            stage.mkdir(mode=0o700)
            for name, value in (("PRIVATE-PROJECTION.json", projection), ("COVERAGE.json", coverage)):
                (stage / name).write_bytes(encode(value))
            stage.rename(args.output)
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(2, f"Review data held: {error}\n")


if __name__ == "__main__":
    main()
