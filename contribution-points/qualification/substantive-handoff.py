"""Reconcile a separately reviewed new category-case through the unposted journal."""
import argparse
from collections import defaultdict
from fractions import Fraction
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'recognition-read')]
from fresh_scorer_handoff import apply_in_lab, need
from portable import Local, jlit, lit
from portable_rc import boot_native, install, rc
from run import load_reviewed_recognition

# Independently specified facts: 5 and 13 each have exact additive value 5/3.
CHAIN = (
    ('establish', '5/3', '5/3', 1), ('grow', '10/3', '5/3', 2),
    ('restatement', '10/3', '0/1', 2), ('correction', '5/3', '-5/3', 1),
    ('reaffirm', '10/3', '5/3', 2),
)
CASE_SCOPE = 'fictional:rc:completion-a06-new-origin-pair'


def verify_case(plans):
    quotes = [quote for quote, _ in plans]
    need(all(quote['scope'] == CASE_SCOPE for quote in quotes), 'wrong new fictional scenario scope')
    actual = tuple((q['operation'], q['successor'], q['delta'], len(q['supported_atoms'])) for q in quotes)
    need(actual == CHAIN, 'the fresh independently prescribed valuation chain did not reconcile')
    first, grown, alternate, removed, restored = quotes
    need(first['supported_atoms'] == removed['supported_atoms']
         and grown['supported_atoms'] == alternate['supported_atoms'] == restored['supported_atoms']
         and alternate['atoms'] == removed['atoms'] == restored['atoms'], 'unsupported alternate or restored atom')
    need(plans[-1][1]['operation'] == 'correction', 'the value-increasing recovery requires separate correction authority')


def verify_journal(plans, actual):
    projected = actual['journal_projection']
    need(projected['posted'] is False and projected['genuine_earned'] is None, 'expected a strictly unposted projection')
    shares = defaultdict(Fraction)
    active = {}
    history, receipts = projected['history'], actual['receipts']
    need(len(history) == len(receipts) == len(plans), 'missing current journal history')
    for (quote, command), row, receipt in zip(plans, history, receipts):
        need((row['quote_id'], row['command_id'], row['operation'], row['previous_exact'], row['successor_exact'])
             == (quote['quote_id'], command['command_id'], command['operation'], quote['baseline'], quote['successor']),
             'journal does not bind the exact externally reviewed quote and command')
        need(receipt['posted'] is False and receipt['official_points'] is None and receipt['head'] == command['command_id']
             and receipt['movement_count'] == len(row['legs']), 'unexpected transaction receipt')
        if quote['operation'] == 'restatement':
            need(row['legs'] == [], 'alternative support caused a second economic movement')
        change = Fraction(0)
        for leg in row['legs']:
            part = Fraction(leg['exact'])
            participant = leg['participant_id']
            if part < 0:
                origin = (leg['reverses_command'], leg['reverses_leg'])
                need(active.pop(origin, None) == (participant, -part), 'inexact or duplicate signed lot reversal')
            else:
                need(part > 0 and leg['reverses_command'] is None, 'unexpected invalid positive journal leg')
                active[(command['command_id'], leg['leg'])] = (participant, part)
            shares[participant] += part
            change += part
        expected = {p: Fraction(value) for p, value in command['allocations'].items()}
        need(change == Fraction(quote['delta']) and {p: v for p, v in shares.items() if v} == expected,
             'each signed journal revision must match the externally approved exact allocations')
    need(projected['collective_exact'] == CHAIN[-1][1]
         and projected['head'] == plans[-1][1]['command_id'], 'wrong current projected balance or cut')
    need({p['participant_id']: Fraction(p['accrued_exact']) for p in projected['participants']} == expected,
         'wrong projected participant balances')
    for p in projected['participants']:
        value = expected[p['participant_id']]
        need(int(p['whole_accrued']) == int(value) and Fraction(p['fractional_carry']) == value - int(value)
             and p['authorized_realization'] == '0/1' and p['posted'] is False, 'wrong display, carry or realization')
    return {p.removeprefix('fixture:'): share for p, share in plans[-1][1]['allocations'].items()}


def exercise_pg(pg_bin, plans):
    with Local(pg_bin) as lab:
        install(lab)
        domain, scope, _, people = boot_native(lab)
        protected = lab.read(domain, scope, people[0])
        actual = apply_in_lab(lab, plans)
        allocation = verify_journal(plans, actual)
        quote, command = plans[-1]
        replay = rc('apply', jlit(command))
        need(json.loads(lab.query(replay, role='writer')) == actual['receipts'][-1], 'exact retry changed its receipt')
        subprocess.run([lab.pg/'pg_ctl', '-D', lab.data, '-m', 'immediate', '-w', 'stop'],
                       check=True, env=lab.base, capture_output=True, timeout=15)
        lab.proc.wait(timeout=10)
        lab.restart()
        read = rc('read_effect', lit(quote['effect_id']), lit(quote['revision']))
        need(json.loads(lab.query(read, role='reader')) == actual['journal_projection'], 'crash recovery changed the exact projection')
        need(json.loads(lab.query(replay, role='writer')) == actual['receipts'][-1], 'post-recovery retry changed the exact receipt')
        need(lab.read(domain, scope, people[0]) == protected, 'the unrelated prior journal changed')
        return actual, allocation


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--pg-bin', required=True, type=Path)
    cli.add_argument('--portfolio', required=True, type=Path)
    cli.add_argument('--allocation-plan', required=True, type=Path)
    cli.add_argument('--plan-sha256', required=True)
    cli.add_argument('--recognition-plan', required=True, type=Path)
    cli.add_argument('--recognition-sha256', required=True)
    args = cli.parse_args()
    try:
        plans, record = load_reviewed_recognition(args)
        verify_case(plans)
        result, allocation = exercise_pg(args.pg_bin, plans)
        expected = dict(receipt=record['id'], target=record['target'], allocation=allocation,
                        collective=CHAIN[-1][1], title=record['title'])
        print(json.dumps({'status': 'reviewed-exact-disposable-journal', 'posting': False,
                          'case': 'A06-new-origin-pair', 'exactRetry': True, 'immediateRecovery': True,
                          'priorFictionalLegacyPreserved': True, 'nativeOracle': expected, **result}, indent=2, sort_keys=True))
    except (OSError, ValueError, RuntimeError, TypeError, KeyError, subprocess.SubprocessError) as exc:
        cli.exit(2, f'HOLD: {exc}\n')


if __name__ == '__main__':
    main()
