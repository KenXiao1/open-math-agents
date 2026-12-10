"""Exercise receipt-to-correction proposals using a fresh disposable PostgreSQL 16.16 ledger."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from copy import deepcopy
from fractions import Fraction
import json
from pathlib import Path
import runpy
import signal
import subprocess
import sys
from threading import Barrier
from time import monotonic, sleep

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from portable import Local, jlit, lit, pin
from portable_rc import boot_native, install, rc

mixed = runpy.run_path(str(ROOT / 'qualification' / 'mixed-ledger.py'))
query, denied, snapshot, raw_census, install_mixed, record = (
    mixed[key] for key in ('query', 'denied', 'snapshot', 'raw_census', 'install_mixed', 'record'))
TABLES = ('commands', 'legs', 'active_lots', 'effects', 'quotes', 'atom_interlock', 'reservation_components', 'projections')


def register(lab, p):
    q, c = p['quote'], p['command']
    enrolled = 'array[' + ','.join(map(lit, q['atoms'])) + ']::text[]'
    values = [q['effect_id'], q['frame_id'], q['policy_id'], q['scope'], c['owner_authority']]
    assert lab.query(rc('enroll_effect', *map(lit, values), enrolled), role='setup') == 't'
    approve_accounting(lab, p)


def approve_accounting(lab, p):
    assert query(lab, 'qualify_quote', 'qualification', p['quote']) == 't'
    assert query(lab, 'approve', 'authority', p['command']) == 't'


def post(lab, p):
    response = json.loads(query(lab, 'apply', 'writer', p['command']))
    assert response['posted'] is False and response['official_points'] is None
    assert response['head'] == p['command']['command_id'] and response['collective_exact'] == p['quote']['successor']
    return response


def read(lab, p, *, old=False):
    args = [lit(p['quote']['effect_id'])]
    if old:
        args.append(lit(p['quote']['revision']))
    return json.loads(lab.query(rc('read_effect', *args), role='reader'))


def project(lab, plan):
    args = (*map(lit, (plan['quote']['effect_id'], plan['command']['command_id'])), '0')
    refused = lab.outcome(rc('project', *args), role='projection')
    assert refused.returncode and 'current independent exact projection authorization required' in refused.stderr
    assert lab.query(rc('approve_projection', *args), role='authority') == 't'
    lab.query(rc('project', *args), role='projection')
    return read(lab, plan)


def verify_journal(document, first, correction, rightful, displaced, replacement, expected_delta):
    history = document['history']
    assert len(history) == 2
    assert [row['command_id'] for row in history] == [first['command']['command_id'], correction['command']['command_id']]
    original, corrected = history
    assert original['legs'] == [{'leg': 1, 'participant_id': displaced, 'exact': '7/3', 'reverses_command': None, 'reverses_leg': None}]
    old_leg = next(leg for leg in corrected['legs'] if leg['reverses_command'])
    new_leg = next(leg for leg in corrected['legs'] if not leg['reverses_command'])
    assert len(corrected['legs']) == 2
    assert old_leg == {'leg': old_leg['leg'], 'participant_id': displaced, 'exact': '-7/3',
                       'reverses_command': first['command']['command_id'], 'reverses_leg': 1}
    assert new_leg == {'leg': new_leg['leg'], 'participant_id': rightful, 'exact': replacement, 'reverses_command': None, 'reverses_leg': None}
    assert sum(map(lambda leg: Fraction(leg['exact']), corrected['legs'])) == expected_delta
    assert Fraction(corrected['successor_exact']) - Fraction(corrected['previous_exact']) == expected_delta
    assert document['collective_exact'] == replacement
    assert [(p['participant_id'], p['accrued_exact'], p['authorized_realization']) for p in document['participants']] == [(rightful, replacement, '0/1')]
    assert document['posted'] is False and document['genuine_earned'] is None
    return {'original': original['legs'], 'correction': corrected['legs'], 'collective': replacement,
            'delta': f'{expected_delta.numerator}/{expected_delta.denominator}', 'participant': rightful}


def wait_writer(lab, condition, reason):
    deadline = monotonic() + 5
    while monotonic() < deadline:
        if lab.query(f"select count(*) from pg_stat_activity where usename='l3_writer' and {condition};", role='admin') == '1':
            return
        sleep(.025)
    raise AssertionError(reason)


def crash_uncommitted(lab, plan):
    before = snapshot(lab, TABLES)
    marker = 'owned priority accounting pause'
    sql = 'begin; ' + rc('apply', jlit(plan['command'])) + f" select pg_sleep(9) /* {marker} */; commit;"
    with ThreadPoolExecutor(max_workers=1) as clients:
        client = clients.submit(lab.outcome, sql, 'writer')
        wait_writer(lab, f"wait_event='PgSleep' and position('{marker}' in query)>0",
                    'owned writer did not reach post-movement precommit pause')
        lab.proc.send_signal(signal.SIGQUIT)
        lab.proc.wait(timeout=12)
        assert client.result(timeout=12).returncode
    lab._start()
    assert snapshot(lab, TABLES) == before


def commit_without_receipt(lab, plan, alternate, committed):
    apply = rc('apply', jlit(plan['command'])).rstrip(';')
    sql = f"begin;\n{apply} \\g /dev/null\nselect pg_sleep(2) /* priority before commit */;\ncommit;\n"
    sql += 'select pg_sleep(9) /* priority after durable commit */;'
    with ThreadPoolExecutor(max_workers=2) as clients:
        first = clients.submit(lab.outcome, sql, 'writer')
        wait_writer(lab, "wait_event='PgSleep' and position('priority before commit' in query)>0",
                    'correction did not hold the current effect before commit')
        second = clients.submit(lab.outcome, rc('apply', jlit(alternate['command'])), 'writer')
        wait_writer(lab, "wait_event_type='Lock'", 'alternate approved correction did not contend on the effect')
        wait_writer(lab, "wait_event='PgSleep' and position('priority after durable commit' in query)>0",
                    'client did not reach the postcommit channel failure boundary')
        competing = second.result(timeout=5)
        assert competing.returncode and 'frame, scope, policy, authority or predecessor mismatch' in competing.stderr
        committed()
        recovered = snapshot(lab, TABLES)
        lab.proc.send_signal(signal.SIGQUIT)
        lab.proc.wait(timeout=12)
        unacknowledged = first.result(timeout=12)
        assert unacknowledged.returncode and not unacknowledged.stdout.strip()
    lab._start()
    assert snapshot(lab, TABLES) == recovered
    return post(lab, plan)


def exercise(pg, *, initialize=install, observe=None, replacement_intake=None, resources=None):
    fixture_path = ROOT / 'activation' / 'qualify-priority-fixtures.mjs'
    fixture = json.loads(subprocess.run(['node', str(fixture_path)], check=True, capture_output=True, text=True, timeout=15).stdout)
    rightful, displaced = fixture['people']
    with (Local(pg) if resources is None else nullcontext(resources.enter_context(Local(pg)))) as lab:
        initialize(lab)
        legacy_domain, legacy_scope, _, legacy_people = boot_native(lab)
        if observe:
            observe(lab, None, 'legacy-ready', fixture)
        legacy = lab.read(legacy_domain, legacy_scope, legacy_people[0])
        install_mixed(lab)
        lab.query((ROOT / 'activation' / 'priority.sql').read_text(), role='admin')
        for p in fixture['people']:
            assert lab.query(rc('new_person', lit(p)), role='setup') == 't'
        census = raw_census(lab)
        reps = [record(entry['atom'], [pin(['protected V5 stable component', entry['atom']])]) for entry in census]
        for key in ('ownership', 'replacement'):
            reps.extend(record(x['atom'], [x['component']]) for x in fixture[key]['mappings'])
        reservation_packet = {'id': 'fixture:priority-reservation-census', 'predecessor': None, 'census': census, 'representations': reps}
        mixed['authorize_packet'](lab, reservation_packet)
        assert json.loads(query(lab, 'reconcile_reservations', 'writer', reservation_packet))['posting'] is False
        if observe:
            observe(lab, None, 'prepared', fixture)
        results = {}
        for key, amount in [('ownership', '7/3'), ('replacement', '13/5')]:
            data = fixture[key]
            booked, retained, rival, pack = [data[k] for k in ('booked', 'retained', 'rival', 'correction')]
            plan = pack['proposal']
            for b in (booked, retained, rival):
                register(lab, b)
            before_booking = post(lab, booked)
            post(lab, retained)
            first, residual = project(lab, booked), project(lab, retained)
            if observe:
                observe(lab, key, 'initial', data)
            guard = rc('guard_priority_effect', lit(booked['quote']['effect_id']), lit(booked['command']['command_id']))
            assert lab.query(guard, role='setup') == 't'
            approve_accounting(lab, plan)
            assert read(lab, booked) == first
            unchanged = snapshot(lab, TABLES)
            denied(lab, 'apply', 'writer', plan['command'], 'independent exact priority correction approval unavailable')
            denied(lab, 'qualify_priority_correction', 'writer', pack, 'permission denied')
            denied(lab, 'approve_priority_correction', 'authority', pack, 'exact independently qualified priority packet required')
            assert query(lab, 'qualify_priority_correction', 'qualification', pack) == 't'
            denied(lab, 'approve_priority_correction', 'qualification', pack, 'permission denied')
            changed = deepcopy(pack)
            changed['approval'] = '0' * 64
            denied(lab, 'approve_priority_correction', 'authority', changed, 'exact independently qualified priority packet required')
            assert snapshot(lab, TABLES) == unchanged
            assert query(lab, 'approve_priority_correction', 'authority', pack) == 't'
            stale = data['samePredecessor']
            approve_accounting(lab, stale['proposal'])
            assert query(lab, 'qualify_priority_correction', 'qualification', stale) == 't'
            assert query(lab, 'approve_priority_correction', 'authority', stale) == 't'
            if key == 'ownership':
                crash_uncommitted(lab, plan)
                outcome = commit_without_receipt(lab, plan, stale['proposal'],
                    lambda: observe(lab, key, 'accounting-advanced', data) if observe else None)
            else:
                start = Barrier(2, timeout=5)

                def compete(p):
                    start.wait()
                    return lab.outcome(rc('apply', jlit(p['command'])), role='writer')

                with replacement_intake(lab) if replacement_intake else nullcontext():
                    with ThreadPoolExecutor(max_workers=2) as clients:
                        fixed, duplicate = list(clients.map(compete, [plan, rival]))
                    assert fixed.returncode == 0
                    assert duplicate.returncode and 'stable coverage already reserved' in duplicate.stderr
                    outcome = json.loads(fixed.stdout)
                    if observe:
                        observe(lab, key, 'accounting-advanced', data)
            assert outcome['movement_count'] == 2
            assert read(lab, plan) == {'serve_status': 'projection_pending'}
            assert read(lab, booked, old=True) == {'serve_status': 'stale_revision'}
            if observe:
                observe(lab, key, 'stale', data)
            recovered = snapshot(lab, TABLES)
            denied(lab, 'apply', 'writer', stale['proposal']['command'], 'frame, scope, policy, authority or predecessor mismatch')
            assert snapshot(lab, TABLES) == recovered
            if key == 'replacement':
                lab.proc.send_signal(signal.SIGQUIT)
                lab.proc.wait(timeout=12)
                lab._start()
            assert snapshot(lab, TABLES) == recovered and post(lab, plan) == outcome and post(lab, booked) == before_booking
            changed_retry = {**plan['command'], 'allocations': {displaced: amount}}
            denied(lab, 'apply', 'writer', changed_retry, 'command ID restatement differs from exact original')
            assert snapshot(lab, TABLES) == recovered
            final = project(lab, plan)
            if observe:
                observe(lab, key, 'projected', data)
            journal = verify_journal(final, booked, plan, rightful, displaced, amount, Fraction(amount) - Fraction('7/3'))
            assert read(lab, retained) == residual
            assert snapshot(lab, TABLES)['reservation_components'] == unchanged['reservation_components']
            assert lab.read(legacy_domain, legacy_scope, legacy_people[0]) == legacy
            assert final['history'][0] == first['history'][0]
            results[key] = {'decision': data['decision'], 'asKnown': data['asKnown'], 'materialRevision': data['revised'],
                            'additionalWorkComparison': data['additional'], 'journal': journal, 'preservedResidual': residual['participants'],
                            'stableReservationUnchanged': True, 'accountingAndCorrectionAuthorityIndependentGates': True,
                            'projectionRequiredExactAuthority': True, 'unmodifiedOriginalHistory': True, 'exactRetryAfterCrash': True, 'staleAuthorizedPredecessorRefused': True,
                            'signedFixtureWitness': data['witness']}
            if observe:
                observe(lab, key, 'corrected', data)
        return {'engine': lab.version, 'nonposting': True, 'legacyProjectionUnchanged': True,
                'crashDuringUncommittedCorrectionRolledBack': True, 'committedWithoutClientReceiptRecovered': True,
                'concurrentAlternateCorrectionAndDuplicateBookingRefused': True, 'cases': results}


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--pg-bin', type=Path, required=True)
    args = cli.parse_args()
    print(json.dumps(exercise(args.pg_bin), sort_keys=True, indent=2))
