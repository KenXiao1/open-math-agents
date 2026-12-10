"""Exercise the normal PG publisher with fixed, out-of-band fictional transitions."""
import argparse
from hashlib import sha256
import json
import re
from functools import partial
from http.server import HTTPServer
from pathlib import Path
from runpy import run_path
import signal
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'recognition-read')]
from portable import Local, fixture, jlit, lit
from portable_rc import boot_native, rc
from run import Handler, install_reader, write_endpoint
from seed import ATOMS, BOOKED, authorize_journal, book, publish, query, reviewed_demo, seed_demo


class ActivationHTTPServer(HTTPServer):
    # Queue simultaneous loopback reads while the single handler holds the rehearsal's cut.
    request_queue_size = 16


def seed_portfolio(lab):
    handle = 'fixture-pager'
    target = 'Erdos17.erdos_17'
    person = f'fixture:{handle}'
    assert lab.query(rc('new_person', lit(person)), role='setup') == 't'
    assert query(lab, 'new_account', 'setup', lit(handle), lit(person)) == 't'
    for i in range(13):
        pending = i == 0
        record = reviewed_demo(f'fictional-portfolio-{i:02}', f'Fictional portfolio record {i:02}',
            ((handle, 'Submitter' if pending else 'Formalizer'),),
            'Mathematical checking is pending.' if pending else 'The local fictional control checked this scoped result.',
            'Reviewed fictional portfolio pagination and status control.', relation='independent')
        record['target'] = target
        record['evidence']['url'] = f'https://wiki.lefttosolve.com/d/{target}'
        record['support'] = []
        if pending:
            record.update(recognition='pending', additionalBenefit=None)
        publish(lab, record, 0)


def exercise(lab, server, control, command, quote, publication, activation):
    partial_command = None
    for action in ('correct', 'publish', 'withdraw'):
        requested = control / f'{action}.request'
        while not requested.exists():
            server.handle_request()
        if requested.is_symlink() or not requested.is_file() or requested.stat().st_size != 0:
            raise ValueError('Invalid owned fixture control file')
        if action == 'correct':
            if activation:
                activation['accounting_changed'] = True
            partial_command, _, result = book(
                lab, 3, 'correction', '7/3', '5/3', '-2/3', {'fixture-author': '5/3'},
                command, quote, status='partial', supported=ATOMS[:1],
            )
            assert result['movement_count'] == 1 and result['posted'] is False
            if activation:
                current = rehearsal_accounting_cuts(lab)
                assert current['legacy'] == activation['ledger']['legacy'] and current['journal'] != activation['ledger']['journal']
                (control / 'accounting-cut.json').write_text(json.dumps({'initial': activation['ledger'], 'current': current, 'posting': False}) + '\n')
        elif action == 'publish':
            publish(lab, {**publication, 'journal': authorize_journal(lab, partial_command),
                'mathematicalSupport': 'One independently supported route remains in the fictional exercise.',
                'reason': 'A fictional support path was invalidated before the corrected publication.'}, 2)
        else:
            assert query(lab, 'withdraw', 'authority', lit(BOOKED), '3') == 't'
        with (control / f'{action}.done').open('x'):
            pass
    commands = lab.query('select count(*) from scoringrc.commands;', role='admin')
    assert commands == '3'
    server.serve_forever()


def seed_legacy_obligations(lab):
    boot_native(lab)
    _, (owed, _, _), roster = fixture()
    scope = owed['changes'][0]['scope']
    lab.seed(owed['domain'], scope)
    for person in roster:
        lab.ctl('new_participant', 'setup', lit(person))
    lab.ctl('qualify', 'qualification', jlit(owed))
    lab.ctl('approve', 'authority', jlit(owed))
    committed = lab.write('apply', 'writer', owed)
    assert committed['posting'] is False


def rehearsal_accounting_cuts(lab):
    """Bind the actual fixture ledger and protected V5 projection at one read snapshot."""
    data = lab.query("""begin isolation level repeatable read read only;
        select jsonb_build_object(
            'journal', (select jsonb_agg(i) from (
                select to_jsonb(c) as command, to_jsonb(q) as quote,
                (select jsonb_agg(to_jsonb(l) order by l.leg) from scoringrc.legs l where l.command_id=c.id) as legs
                from scoringrc.commands c join scoringrc.quotes q on q.id=c.quote_id order by c.id collate "C") i),
            'legacy', jsonb_build_object(
                'commands', (select jsonb_agg(to_jsonb(c) order by c.id collate "C") from scoring4.commands c),
                'works', (select jsonb_agg(to_jsonb(w) order by w.work collate "C") from scoring4.works w),
                'movements', (select jsonb_agg(to_jsonb(m) order by m.command collate "C", m.leg) from scoring4.movements m),
                'projection', (select jsonb_agg(to_jsonb(p) order by p.work collate "C") from scoring4.projected p)
            )
        ); commit;""", role='admin')
    source = json.loads(data)
    legacy = source['legacy']
    projected = {row['work'] for row in legacy['projection']}
    works = {row['work'] for row in legacy['works']}
    assert len(legacy['commands']) == 2 and len(legacy['movements']) == 2 and len(works) == 2 and len(projected) == 1
    assert projected < works and source['journal']
    return {key: sha256(json.dumps(source[key], sort_keys=True, separators=(',', ':')).encode()).hexdigest()
            for key in ('journal', 'legacy')}


def exercise_activation(server, control, activation):
    for action in ('advance', 'rollback'):
        requested = control / f'{action}.request'
        while not requested.exists():
            server.handle_request()
        if requested.is_symlink() or not requested.is_file() or requested.stat().st_size != 0:
            raise ValueError('Invalid owned activation control file')
        activation[action]()
        with (control / f'{action}.done').open('x'):
            pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pg-bin', required=True, type=Path)
    parser.add_argument('--endpoint-file', required=True, type=Path)
    parser.add_argument('--activation-review', metavar='COMMIT')
    args = parser.parse_args()

    def stop(_signal, _frame):
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    control = args.endpoint_file.parent / 'recognition-transition'
    control.mkdir(mode=0o700)
    with Local(args.pg_bin) as lab:
        reader = install_reader(lab)
        command, quote, _, publication, _ = seed_demo(lab)
        seed_portfolio(lab)
        handler = Handler
        activation = None
        if args.activation_review:
            if not re.fullmatch(r'[a-f0-9]{40}', args.activation_review):
                parser.error('expected an exact activation source commit')
            sys.path.insert(0, str(ROOT / 'activation'))
            from catchup_preview import handler_for
            seed_legacy_obligations(lab)
            ledger = rehearsal_accounting_cuts(lab)
            activation = run_path(str(ROOT / "activation" / "qualify-catchup.py"))["seed_native_review"](lab, ledger, args.activation_review)
            activation["ledger"] = ledger
            handler = handler_for(lab, activation)
        http_server = ActivationHTTPServer if activation else HTTPServer
        with http_server(('127.0.0.1', 0), partial(handler, reader=reader)) as server:
            server.timeout = .1
            write_endpoint(args.endpoint_file, server, reader.token)
            try:
                if activation:
                    exercise_activation(server, control, activation)
                exercise(lab, server, control, command, quote, publication, activation)
            finally:
                args.endpoint_file.unlink(missing_ok=True)


if __name__ == '__main__':
    main()
