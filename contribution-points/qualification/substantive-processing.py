"""Exercise bounded concurrent fractional correction and recognition in an owned PG lab."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from fractions import Fraction
from functools import partial
from http.server import HTTPServer
import json
from pathlib import Path
import subprocess
import sys
from threading import Event, Lock, Thread
from time import perf_counter
from urllib.parse import urlencode
from urllib.request import build_opener, ProxyHandler, Request

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'recognition-read')]
from portable import DB, Local, jlit, lit, pin
from portable_rc import boot_native, frozen, rc
from qualification_support import counts, expect_error
from run import Handler, MAX_BYTES, install_reader
from seed import TARGET, publish, query, reviewed_demo

SIZES = (16, 64, 256)
ALPHA, BETA, FORMALIZER = 'fixture-scale-alpha', 'fixture-scale-beta', 'fixture-scale-formalizer'
OWNER = 'fixture:processing-owner'
FRAME = 'fixture:processing-measure'
POLICY = 'fixture:processing-policy'
SCOPE = 'fixture:processing-scope'
ORIGINAL = {ALPHA: '8/3', BETA: '4/1'}
REDISTRIBUTED = {ALPHA: '5/3', BETA: '5/1'}
PARTIAL = {ALPHA: '2/1', BETA: '3/1'}
WHEN = datetime(2026, 12, 1, tzinfo=timezone.utc)


class MeasuredLocal(Local):
    def __init__(self, path):
        super().__init__(path)
        self.observed = defaultdict(list)
        self.observed_lock = Lock()

    def outcome(self, sql, role='reader', db=DB):
        started = perf_counter()
        result = super().outcome(sql, role, db)
        with self.observed_lock:
            self.observed[role].append((perf_counter() - started) * 1000)
        return result

    def query_timings(self):
        with self.observed_lock:
            values = {role: sorted(samples) for role, samples in self.observed.items()}
        return {role: {'calls': len(samples), 'medianRoundTripMs': round(samples[len(samples)//2], 3),
                       'maxRoundTripMs': round(samples[-1], 3)} for role, samples in values.items()}


def amount(value):
    value = Fraction(value)
    return f'{value.numerator}/{value.denominator}'


def roster(index):
    return sorted(pin(['processing workload exact atom', index, atom]) for atom in range(4))


def other_version(index):
    return pin(['processing alternate version of existing coverage', index])


def install_processing_cut(lab, size):
    census = json.loads(lab.query("""select jsonb_agg(jsonb_build_object('atom',atom,'lane',lane,'owner',canonical_owner)
        order by atom collate "C") from scoringrc.atom_interlock;""", role="admin"))
    assert census and all(row['lane'] == 'integer-v5' for row in census)
    inherited = [(row['atom'], pin(['retained processing integer coverage', row['atom']])) for row in census]
    mappings = inherited[:]
    for index in range(size):
        atoms = roster(index)
        mappings.extend((atom, pin(['canonical processing coverage', atom])) for atom in atoms)
        if index % 8 == 0:
            mappings.append((other_version(index), pin(['canonical processing coverage', atoms[0]])))
    packet = dict(id='fixture:processing-mixed-epoch', predecessor=None, census=census,
                  representations=[dict(atom=atom, components=[component], evidence=pin([atom, component]))
                                   for atom, component in sorted(mappings)])
    lab.query(frozen('sql/mixed-reservations.sql'), role='admin')
    wire = jlit(packet)
    assert lab.query(rc('qualify_reservations', wire), role='qualification') == 't'
    assert lab.query(rc('approve_reservations', wire), role='authority') == 't'
    assert json.loads(lab.query(rc('reconcile_reservations', wire), role='writer'))['representations'] == len(mappings)
    return len(mappings)


def install_effect(lab, effect, atoms, frame=FRAME, scope=SCOPE):
    assert lab.query(rc('enroll_effect', *map(lit, (effect, frame, POLICY, scope, OWNER)),
                        'array[' + ','.join(map(lit, atoms)) + ']::text[]'), role='setup') == 't'


def prepare(lab, effect, atoms, revision, operation, total, shares, status='accrued', predecessor=None,
            supported=None, frame=FRAME, scope=SCOPE):
    prior_quote, prior_command = predecessor or (None, None)
    baseline = prior_quote['successor'] if prior_quote else '0/1'
    quote = dict(quote_id=f'{effect}-quote-{revision}', effect_id=effect, frame_id=frame, policy_id=POLICY,
                 scope=scope, revision=f'r{revision}', operation=operation, baseline=baseline, successor=total,
                 delta=amount(Fraction(total)-Fraction(baseline)), before_state=prior_quote and prior_quote['after_state'],
                 after_state=pin(['state', effect, revision]), atoms=atoms, supported_atoms=atoms if supported is None else supported,
                 prior_quote_id=prior_quote and prior_quote['quote_id'], purpose='fictional-nonposting',
                 source='independent-typed-arithmetic-controls')
    command = {k: quote[k] for k in ('effect_id', 'frame_id', 'policy_id', 'scope', 'revision', 'quote_id', 'operation')}
    command.update(command_id=f'{effect}-command-{revision}', owner_authority=OWNER,
                   allocation_authority='fixture:processing-independent-allocation', quote_sha256=pin(quote),
                   expected_predecessor=prior_command and prior_command['command_id'], support_status=status,
                   allocations={'fixture:' + person: exact for person, exact in shares.items()})
    assert lab.query(rc('qualify_quote', jlit(quote)), role='qualification') == 't'
    assert lab.query(rc('approve', jlit(command)), role='authority') == 't'
    return quote, command


def apply(lab, plan):
    quote, command = plan
    result = json.loads(lab.query(rc('apply', jlit(command)), role='writer'))
    assert result['collective_exact'] == quote['successor'] and result['head'] == command['command_id']
    assert result['posted'] is False and result['official_points'] is None
    return result


def project(lab, plan):
    quote, command = plan
    effect, head = quote['effect_id'], command['command_id']
    args = (lit(effect), lit(head), '0')
    assert lab.query(rc('approve_projection', *args), role='authority') == 't'
    result = json.loads(lab.query(rc('project', *args), role='projection'))
    assert result['genuine_earned'] is None and result['posted'] is False
    return {'effect': effect, 'head': head, 'visibility': 0}


def document(receipt, reference, unpriced=False):
    return reviewed_demo(receipt, 'Fictional processing ' + receipt,
                         [(FORMALIZER, 'Formalizer')] if unpriced else [(ALPHA, 'Author'), (BETA, 'Collaborator')],
                         'Independently useful local support.', 'Separately reviewed fictional processing record.',
                         reference, occurrence=WHEN, relation="independent")


def request(address, token, scope, key, cursor=None):
    if scope == 'economic':
        url = address + '/v1/economic-view?' + urlencode(dict(audience='public', key=key))
    else:
        fields = dict(audience='public', scope=scope, key=key, limit=12)
        if cursor:
            fields['cursor'] = cursor
        url = address + '/v1/public-view?' + urlencode(fields)
    started = perf_counter()
    with build_opener(ProxyHandler({})).open(Request(url, headers={'x-lts-local-recognition': token}), timeout=5) as response:
        assert response.status == 200 and 'no-store' in response.headers['Cache-Control']
        data = response.read(MAX_BYTES + 1)
    assert len(data) <= MAX_BYTES
    return json.loads(data), len(data), round((perf_counter() - started) * 1000, 3)


def walk(address, token, scope, key, expected):
    observed, milliseconds = [], []
    maximum = 0
    cursor, cutoff, first_cursor = None, None, None
    for _ in range((len(expected) + 11) // 12):
        page, size, elapsed = request(address, token, scope, key, cursor)
        maximum = max(size, maximum)
        milliseconds.append(elapsed)
        assert page['status'] == 'current' and page['complete'] is False
        assert 0 < len(page['records']) <= 12 and len(page['support']) <= 12
        cutoff = cutoff or page['cutoff']
        assert page['cutoff'] == cutoff
        for record in page['records']:
            receipt = record['id']
            observed.append(receipt)
            assert record['accounting'] == 'unposted' and record['allocation'] == []
            total, shares = expected[receipt]
            assert record['valuation']['amount'] == total
            if total is None:
                assert record['valuation']['state'] == 'unpriced' and 'fictionalAccrual' not in record
            else:
                accrual = record['fictionalAccrual']
                assert record['valuation']['state'] == 'proposed' and accrual['amount'] == total
                visible = {key: shares[key]} if scope == 'contributor' else shares
                assert accrual['allocationComplete'] is (scope != 'contributor')
                assert {line['beneficiary']: line['amount'] for line in accrual['allocation']} == visible
        cursor = page['next']
        if cursor is None:
            break
        assert len(cursor) <= 256
        first_cursor = first_cursor or cursor
    assert observed == sorted(expected) and cursor is None
    return first_cursor, {'records': len(observed), 'pages': len(milliseconds), 'maxPageBytes': maximum, 'requestMs': milliseconds}


def reconcile(lab, plans, expected, legs):
    quote, command = plans[-1]
    actual = json.loads(lab.query(rc('read_effect', lit(quote['effect_id']), lit(quote['revision'])), role='reader'))
    assert actual['serve_status'] == 'current' and actual['head'] == command['command_id']
    assert actual['collective_exact'] == expected[0] and actual['genuine_earned'] is None
    assert actual['posted'] is False and actual['supported_atoms'] == quote['supported_atoms']
    signed_by_person = defaultdict(Fraction)
    history = actual['history']
    assert len(history) == len(plans) == len(legs)
    for (prior, entry), expected_legs in zip(zip(plans, history), legs):
        revision, owner_command = prior
        assert (entry['command_id'], entry['quote_id'], entry['operation']) == (
            owner_command['command_id'], revision['quote_id'], revision['operation'])
        assert (entry['previous_exact'], entry['successor_exact']) == (revision['baseline'], revision['successor'])
        assert len(entry['legs']) == expected_legs
        assert sum((Fraction(leg['exact']) for leg in entry['legs']), Fraction()) == Fraction(revision['delta'])
        for leg in entry['legs']:
            signed_by_person[leg['participant_id']] += Fraction(leg['exact'])
    shares = {'fixture:' + key: value for key, value in expected[1].items()}
    assert {key: amount(value) for key, value in signed_by_person.items() if value} == shares
    assert {p['participant_id']: p['accrued_exact'] for p in actual['participants']} == shares
    for p in actual['participants']:
        value = Fraction(shares[p['participant_id']])
        assert p['whole_accrued'] == str(int(value)) and p['fractional_carry'] == amount(value - int(value))
        assert p['authorized_realization'] == '0/1' and p['posted'] is False


def measure(pg_bin, size, mixed=False):
    lab_started = perf_counter()
    with MeasuredLocal(pg_bin) as lab:
        reader = install_reader(lab)
        old_domain, old_scope, _, legacy_people = boot_native(lab)
        legacy = lab.read(old_domain, old_scope, legacy_people[0])
        init_seconds = perf_counter() - lab_started
        cut_started = perf_counter()
        representations = install_processing_cut(lab, size) if mixed else 0
        cut_seconds = perf_counter() - cut_started
        for person in (ALPHA, BETA, FORMALIZER):
            identity = lit('fixture:' + person)
            assert lab.query(rc('new_person', identity), role='setup') == 't'
            assert query(lab, 'new_account', 'setup', lit(person), identity) == 't'

        with (HTTPServer(('127.0.0.1', 0), partial(Handler, reader=reader)) as server,
              ThreadPoolExecutor(max_workers=4) as writers, ThreadPoolExecutor(max_workers=1) as contenders):
            serving = Thread(target=server.serve_forever, kwargs={'poll_interval': .1}, daemon=True)
            serving.start()
            address = f'http://127.0.0.1:{server.server_port}'

            def booking(index):
                effect, receipt = f'fixture:processing-{index:04d}', f'fictional-processing-{index:04d}'
                atoms = roster(index)
                install_effect(lab, effect, atoms)
                first = prepare(lab, effect, atoms, 1, 'establish', '20/3', ORIGINAL)
                original = apply(lab, first)
                assert original['movement_count'] == 2
                if index % 8 == 0:
                    assert original == apply(lab, first)
                publish(lab, document(receipt, project(lab, first)), 0)
                return (effect, receipt, atoms, first)

            def corrections(index_and_start):
                index, (effect, receipt, atoms, first) = index_and_start
                lane = index % 4
                eligible = [first]
                movements = [2]
                if index % 8 == 0:
                    alias = effect + '-alias'
                    alias_atoms = [other_version(index)] if mixed else atoms[:1]
                    install_effect(lab, alias, alias_atoms, frame=FRAME+'-alias', scope=SCOPE+'-alias')
                    overlap = prepare(lab, alias, alias_atoms, 1, 'establish', '5/3', {ALPHA: '5/3'},
                                      frame=FRAME+'-alias', scope=SCOPE+'-alias')
                    expect_error(lab.outcome(rc('apply', jlit(overlap[1])), role='writer'),
                                 'stable coverage already reserved' if mixed else 'exact atom already reserved by another canonical lane or effect')
                    # Wait for the duplicate check before the competing correction so the two failures remain distinct.
                if lane == 0:
                    total, shares = '20/3', REDISTRIBUTED
                    change = prepare(lab, effect, atoms, 2, 'correction', total, shares, predecessor=first)
                    if index % 8 == 0:
                        other = prepare(lab, effect, atoms, '2-alternate', 'correction', total, shares, predecessor=first)
                        alternate = contenders.submit(lab.outcome, rc('apply', jlit(other[1])), 'writer')
                        candidate = lab.outcome(rc('apply', jlit(change[1])), role='writer')
                        competed = alternate.result()
                        assert bool(candidate.returncode) != bool(competed.returncode)
                        winner = competed if candidate.returncode else candidate
                        expect_error(candidate if candidate.returncode else competed, 'predecessor mismatch')
                        if candidate.returncode:
                            change = other
                        assert apply(lab, change) == json.loads(winner.stdout)
                        result = json.loads(winner.stdout)
                    else:
                        result = apply(lab, change)
                    movements.append(4)
                elif lane == 1:
                    total, shares = '5/1', PARTIAL
                    change = prepare(lab, effect, atoms, 2, 'correction', total, shares,
                                     status='partial', predecessor=first, supported=atoms[:3])
                    result = apply(lab, change)
                    movements.append(4)
                elif lane == 2:
                    total, shares = '20/3', ORIGINAL
                    change = prepare(lab, effect, atoms, 2, 'restatement', total, shares, predecessor=first)
                    result = apply(lab, change)
                    movements.append(0)
                else:
                    total, shares = '0/1', {}
                    change = prepare(lab, effect, atoms, 2, 'withdraw', total, shares,
                                     status='withdrawn', predecessor=first, supported=[])
                    result = apply(lab, change)
                    movements.append(2)
                assert result['movement_count'] == movements[-1]
                eligible.append(change)
                assert lab.query(rc('read_effect', lit(effect), lit(change[0]['revision'])), role='reader') == '{"serve_status": "projection_pending"}'
                if lane != 3:
                    publish(lab, document(receipt, project(lab, change)), 1)
                    current = {receipt: (total, shares)}
                else:
                    assert query(lab, 'withdraw', 'authority', lit(receipt), '1') == 't'
                    project(lab, change)
                    for scope in ('receipt', 'economic'):
                        withdrawn, _, _ = request(address, reader.token, scope, receipt)
                        assert withdrawn['status'] == 'withdrawn' and 'records' not in withdrawn
                        assert 'fictionalAccrual' not in withdrawn
                    unpriced = receipt + '-unpriced'
                    publish(lab, document(unpriced, None, unpriced=True), 0)
                    current = {unpriced: (None, {})}
                    if index % 8 == 3:
                        total, shares = '20/3', ORIGINAL
                        readmitted = prepare(lab, effect, atoms, 3, 'correction', total, shares, predecessor=change)
                        assert apply(lab, readmitted)['movement_count'] == 2
                        eligible.append(readmitted)
                        movements.append(2)
                        publish(lab, document(receipt, project(lab, readmitted)), 2)
                        current[receipt] = (total, shares)
                return current, (eligible, (total, shares), movements)

            try:
                start = perf_counter()
                booked = list(writers.map(booking, range(size)))
                booking_seconds = perf_counter() - start
                initial = {receipt: ('20/3', ORIGINAL) for _, receipt, _, _ in booked}
                stale, before = walk(address, reader.token, 'problem', TARGET, initial)
                assert sum((Fraction(row[0]) for row in initial.values()), Fraction()) == Fraction(20*size, 3)

                stopped, reading = Event(), Event()
                latency = []

                def live_reads():
                    while not stopped.is_set():
                        page, _, elapsed = request(address, reader.token, 'problem', TARGET)
                        assert page['status'] == 'current' and page['complete'] is False
                        assert all(row['accounting'] == 'unposted' for row in page['records'])
                        latency.append(elapsed)
                        reading.set()
                        stopped.wait(.025)

                with ThreadPoolExecutor(max_workers=1) as read_worker:
                    reading_job = read_worker.submit(live_reads)
                    try:
                        assert reading.wait(5)
                        start = perf_counter()
                        corrected = list(writers.map(corrections, enumerate(booked)))
                        correcting_seconds = perf_counter() - start
                    finally:
                        stopped.set()
                    reading_job.result()
                assert stale is not None
                changed, _, _ = request(address, reader.token, 'problem', TARGET, stale)
                assert changed['status'] == 'changed' and 'records' not in changed
                for index in range(7, size, 8):
                    receipt = booked[index][1]
                    withdrawn, _, _ = request(address, reader.token, 'receipt', receipt)
                    assert withdrawn['status'] == 'withdrawn' and 'records' not in withdrawn
                expected = {key: row for values, _ in corrected for key, row in values.items()}
                contributor = {key: row for key, row in expected.items() if row[0] is not None}
                assert (len(expected), len(contributor)) == (9*size//8, 7*size//8)
                _, problem_read = walk(address, reader.token, 'problem', TARGET, expected)
                _, contributor_read = walk(address, reader.token, 'contributor', ALPHA, contributor)
                start = perf_counter()
                for _, check in corrected:
                    reconcile(lab, *check)
                reconcile_seconds = perf_counter() - start
                totals = [sum((Fraction(row[1][person]) for row in contributor.values()), Fraction()) for person in (ALPHA, BETA)]
                assert totals == [Fraction(46*size, 24), Fraction(28*size, 8)]
                assert sum(totals) == Fraction(130*size, 24)
                expected_counts = f'{17*size//8}|{38*size//8}|{4*size}'
                assert counts(lab) == expected_counts and lab.read(old_domain, old_scope, legacy_people[0]) == legacy
                assert lab.query("select (to_regnamespace('contribution_points_v1') is null and to_regnamespace('lts_automated_points') is null);", role='admin') == 't'

                start = perf_counter()
                subprocess.run([lab.pg/'pg_ctl', '-D', lab.data, '-m', 'immediate', '-w', 'stop'],
                               check=True, env=lab.base, capture_output=True, timeout=15)
                lab.proc.wait(timeout=10)
                lab.restart()
                restart_seconds = perf_counter() - start
                assert counts(lab) == expected_counts and lab.read(old_domain, old_scope, legacy_people[0]) == legacy
                _, recovered = walk(address, reader.token, 'problem', TARGET, expected)
                # Retry a committed original command after recovery without changing any journal count.
                assert apply(lab, booked[0][3])['sequence'] == 1 and counts(lab) == expected_counts
            finally:
                server.shutdown()
                serving.join()
        return {'engine': lab.version, 'effects': size, 'workerLanes': 4, 'contenderLanes': 1, 'competingWrites': size//8,
                'mixedReservationCut': mixed, 'approvedRepresentations': representations, 'setupSeconds': init_seconds,
                'reconciliationCutSeconds': cut_seconds, 'labSeconds': perf_counter() - lab_started,
                'initialCollective': amount(Fraction(20*size, 3)), 'finalCollective': amount(sum(totals)),
                'finalAlpha': amount(totals[0]), 'finalBeta': amount(totals[1]), 'journalCommands': 17*size//8,
                'signedLegs': 38*size//8, 'reservedAtoms': 4*size, 'bookingAndPublicationSeconds': booking_seconds,
                'correctionsAndPublicationSeconds': correcting_seconds, 'exactReconciliationSeconds': reconcile_seconds,
                'concurrentReadMs': latency, 'initialProblem': before, 'finalProblem': problem_read,
                'finalContributor': contributor_read, 'immediateRestartSeconds': restart_seconds, 'recovered': recovered,
                'roleRoundTrips': lab.query_timings(), 'legacyUnchanged': True, 'staleCursorRejected': True,
                'withdrawnEconomicViewRefused': True, 'posting': False}


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--pg-bin', type=Path, required=True)
    cli.add_argument('--size', type=int, choices=SIZES, action='append')
    cli.add_argument('--mixed-reservations', action='store_true')
    options = cli.parse_args()
    for size in options.size or SIZES:
        print(json.dumps(measure(options.pg_bin, size, options.mixed_reservations), sort_keys=True), flush=True)
