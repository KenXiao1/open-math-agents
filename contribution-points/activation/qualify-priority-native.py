"""Qualify signed fictional priority correction through the ordinary native reader."""
import argparse
from contextlib import ExitStack
from datetime import datetime
from fractions import Fraction
from functools import partial
from http.server import HTTPServer
import json
from pathlib import Path
import re
from runpy import run_path
import signal
import sys
from threading import Event, Thread
from time import monotonic, sleep
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'recognition-read')]
from portable import jlit, lit
from portable_rc import rc
from run import Handler, install_reader, statement, write_endpoint
from seed import TARGET, publish, query, reviewed_demo

ALPHA, BETA = 'fixture-priority-alpha', 'fixture-priority-beta'
exercise = run_path(str(ROOT / 'activation' / 'qualify-priority.py'))['exercise']


class QualificationHTTPServer(HTTPServer):
    # Keep one read handler while browser requests for the same cut queue on loopback.
    request_queue_size = 32


def journal_reference(plan):
    c = plan['command']
    return {'effect': c['effect_id'], 'head': c['command_id'], 'visibility': 0}


def participant_history(lab, plan, handle):
    effect = lit(plan['command']['effect_id'])
    return json.loads(lab.query(rc('read_effect', effect, 'null', lit(handle.replace('fixture-', 'fixture:', 1))), role='reader'))


class Rehearsal:
    def __init__(self, resources, endpoint, control, launch_commit):
        self.resources, self.endpoint, self.control, self.launch_commit = resources, endpoint, control, launch_commit
        self.views = {}
        self.opener = build_opener(ProxyHandler({}))

    def start(self, lab, fixture):
        for handle, person in zip((ALPHA, BETA), fixture['people']):
            assert query(lab, 'new_account', 'setup', lit(handle), lit(person)) == 't'
        handler = Handler
        if self.launch_commit:
            from catchup_preview import handler_for
            from launch_cut import seed_launch_cut
            self.launch = seed_launch_cut(lab, self.launch_commit,
                                          cases={case: fixture[case] for case in ('ownership', 'replacement')})
            handler = handler_for(lab, self.launch)
        self.server = self.resources.enter_context(QualificationHTTPServer(('127.0.0.1', 0), partial(handler, reader=self.reader)))
        thread = Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.resources.callback(thread.join, 3)
        self.resources.callback(self.server.shutdown)
        if self.endpoint:
            write_endpoint(self.endpoint, self.server, self.reader.token)
            self.resources.callback(self.endpoint.unlink, missing_ok=True)

    def get(self, scope, key, *, limit=12, cursor=None):
        path = 'economic-view' if scope == 'economic' else 'public-view'
        args = {'audience': 'public', 'key': key}
        if scope != 'economic':
            args.update(scope=scope, limit=limit)
        if cursor:
            args['cursor'] = cursor
        result = self.request(path, args)
        with result:
            assert result.headers['Cache-Control'] == 'private, no-store, max-age=0'
            return json.load(result)

    def request(self, path, args, *, method='GET'):
        return self.opener.open(Request(f'http://127.0.0.1:{self.server.server_port}/v1/{path}?{urlencode(args)}',
            method=method, headers={'x-lts-local-recognition': self.reader.token}), timeout=5)

    def check_activation(self, status, generation, manifest=None):
        requests = {'aggregate': {}, 'alpha': {'scope': 'profile', 'key': 'fixture:priority-alpha'},
                    'beta': {'scope': 'profile', 'key': 'fixture:priority-beta'},
                    'problem': {'scope': 'problem', 'key': self.launch['problem']}}
        observations = {}
        for label, scope in requests.items():
            with self.request('activation-review', {'generation': generation, **scope}) as result:
                assert result.headers['Cache-Control'] == 'private, no-store, max-age=0'
                body = json.load(result)
            assert body['status'] == status and body['generation'] == generation
            if manifest:
                assert body['manifest'] == manifest and body['posting'] is False
            else:
                assert set(body) == {'status', 'generation'}
            observations[label] = body
        return observations

    def replacement_intake(self, lab):
        from launch_cut import intake_during_correction
        return intake_during_correction(lab, self.launch)

    def checkpoint(self, lab, case, phase, main, residual, *, plan=None, value=None, owner=None):
        slug = f'{case}-{phase}'
        receipt = self.get('receipt', main)
        a = self.get('contributor', ALPHA)
        b = self.get('contributor', BETA)
        problem = self.get('problem', TARGET)
        aggregate = self.get('economic', main)
        retained = self.get('economic', residual)
        assert retained['posting'] is False and retained['officialPoints'] is None
        assert retained['fictionalAccrual'] == {'amount': '5/7', 'allocationComplete': True,
                                                'allocation': [{'beneficiary': BETA, 'amount': '5/7'}]}
        assert problem['status'] == 'current'
        expected_residuals = {residual} | ({'fictional-priority-ownership-residual'} if case == 'replacement' else set())
        assert {row['id'] for row in problem['records'] if row['id'] != main} == expected_residuals
        assert all(row['fictionalAccrual']['amount'] == '5/7' for row in problem['records'] if row['id'] in expected_residuals)
        by_receipt = {item['receipt']: item['relation'] for item in problem['support']}
        assert all(by_receipt[item] == 'independent' for item in expected_residuals)
        current = [row for row in problem['records'] if row['id'] == main]
        if value is not None:
            assert receipt['status'] == 'current' and receipt['complete'] and current == receipt['records']
            record, = current
            assert by_receipt[main] == 'alternative'
            assert record['accounting'] == 'unposted' and record['allocation'] == []
            assert record['valuation']['amount'] == value and record['recognition'] == 'recognized'
            quote = plan['quote']
            assert record['valuation']['policy'] == quote.get('priority_correction', {}).get('replacementPolicy', quote['policy_id'])
            assert record['attribution'] == [{'handle': owner, 'label': 'Author'}]
            assert aggregate['posting'] is False and aggregate['officialPoints'] is None
            assert aggregate['fictionalAccrual'] == record['fictionalAccrual'] == {
                'amount': value, 'allocationComplete': True, 'allocation': [{'beneficiary': owner, 'amount': value}]}
            amount = sum(Fraction(row['fictionalAccrual']['amount']) for row in problem['records'])
            assert amount == Fraction(value) + len(expected_residuals) * Fraction('5/7')
            if phase == 'initial':
                assert record['changes'] == []
                assert not any(row['id'] == main for row in a.get('records', []))
                assert any(row['id'] == main for row in b['records'])
            else:
                shares = {row['beneficiary']: (row['previous'], row['current'], row['delta'])
                          for row in record['changes'] if row['type'] == 'allocation'}
                assert shares == {ALPHA: ('0/1', value, value), BETA: ('7/3', '0/1', '-7/3')}
                valuation = [(row['previous'], row['current'], row['delta']) for row in record['changes'] if row['type'] == 'valuation']
                assert valuation == ([('7/3', '13/5', '4/15')] if case == 'replacement' else [])
                for view, handle, allocation in ((a, ALPHA, [{'beneficiary': ALPHA, 'amount': value}]), (b, BETA, [])):
                    corrected, = [row for row in view['records'] if row['id'] == main]
                    assert corrected['fictionalAccrual']['allocation'] == allocation
                    assert {row['type'] for row in corrected['changes']} == {'allocation', 'attribution'}
                    assert all((row['beneficiary'] or row['role']['handle']) == handle for row in corrected['changes'])
                    assert corrected['fictionalAccrual']['allocationComplete'] is False
        else:
            assert receipt['status'] == aggregate['status'] == phase
            assert not receipt.get('records') and not aggregate.get('fictionalAccrual') and not current
            assert not any(row['id'] == main for view in (a, b) for row in view.get('records', []))

        evidence = {'receipt': receipt, 'alpha': a, 'beta': b, 'problem': problem, 'economic': aggregate, 'retained': retained}
        if plan:
            evidence['scopedJournals'] = {handle: participant_history(lab, plan, handle) for handle in (ALPHA, BETA)}
        self.views[slug] = evidence
        if self.control:
            waiting = self.control / f'.{slug}.tmp'
            with waiting.open('x') as marker:
                json.dump({'phase': slug, 'receiptStatus': receipt['status'], 'amount': value, 'owner': owner}, marker)
            waiting.rename(self.control / f'{slug}.ready')
            reply = self.control / f'{slug}.continue'
            deadline = monotonic() + 180
            while not reply.exists() and monotonic() < deadline:
                sleep(.1)
            if reply.is_symlink() or not reply.is_file() or reply.stat().st_size != 0:
                raise RuntimeError(f'No valid native qualification acknowledgement for {slug}')

    def observe(self, lab, case, phase, data):
        if phase == 'legacy-ready':
            if self.launch_commit:
                from launch_cut import seed_launch_owed
                seed_launch_owed(lab)
            return
        if phase == 'prepared':
            self.start(lab, data)
            return

        main = f'fictional-priority-{case}'
        residual = f'{main}-residual'
        booked = data['booked']
        correction = data['correction']['proposal']
        title = 'Fictional ownership-only priority correction' if case == 'ownership' else 'Fictional priority entitlement replacement'
        displaced = data['decision']['contenders'][1]
        winner = data['decision']['winner']
        occurrence = datetime.fromisoformat(displaced['occurredAt'].replace('Z', '+00:00'))
        if phase == 'initial':
            existing = reviewed_demo(main, title, ((BETA, 'Author'),), 'The previously reviewed fictional filing cleared verification first.',
                'Prior fictional booking preserved while the delayed earlier filing was under review.', journal_reference(booked), occurrence, relation='alternative')
            self.views[f'{case}-original-review-sha256'] = publish(lab, existing, 0)
            additional = reviewed_demo(residual, 'Fictional independently useful additional work', ((BETA, 'Formalizer'),),
                'Independent comparison found a separate contribution in the later submission.',
                'Additional exact work remains distinct from the disputed overlap.', journal_reference(data['retained']), occurrence, relation='independent')
            publish(lab, additional, 0)
            if self.launch_commit:
                from launch_cut import note_replacement_initial, publish_launch_cut
                if case == 'ownership':
                    publish_launch_cut(lab, self.launch, 'initial')
                else:
                    note_replacement_initial(lab, self.launch)
                    self.views['replacement-initial-predecessor-cut'] = self.check_activation('stale', self.launch['generation'])
            first = self.get('problem', TARGET, limit=1)
            self.cursor = first['next']
            next_page = self.get('problem', TARGET, limit=1, cursor=self.cursor)
            assert self.cursor and first['records'][0]['id'] < next_page['records'][0]['id']
            attempted = self.reader.outcome(statement('withdraw', lit(main), '1'))
            assert attempted.returncode and 'permission denied' in attempted.stderr
            try:
                self.request('public-view', {'scope': 'receipt', 'audience': 'public', 'key': main}, method='POST')
            except HTTPError as exc:
                with exc:
                    assert exc.code == 405
            else:
                raise AssertionError('ordinary recognition endpoint accepted a mutation')
            self.checkpoint(lab, case, phase, main, residual, plan=booked, value='7/3', owner=BETA)
            return
        if phase == 'accounting-advanced':
            if self.launch_commit:
                from launch_cut import mark_launch_stale
                mark_launch_stale(self.launch, lab=lab)
                self.views[f'{case}-accounting-advanced-cut'] = self.check_activation('stale', self.launch['generation'])
            return

        winner_check = data['witness']['evidence'][winner['check']]['body']
        displaced_check = data['witness']['evidence'][displaced['check']]['body']
        after = reviewed_demo(main, title, ((ALPHA, 'Author'),),
            f"The later filing passed at {displaced_check['checkedAt']}. An independently checked identical retry passed "
            f"at {winner_check['checkedAt']} and binds the earlier original filing at {winner['occurredAt']}.",
            'The independently authorized correction changed the rightful contributor for the overlapping effect.',
            journal_reference(correction), occurrence, relation='alternative')
        if phase == 'stale':
            digest = query(lab, 'qualify', 'qualification', jlit(after))
            unready = lab.outcome(statement('publish', lit(main), '1', lit(digest), "clock_timestamp()+interval '8 hours'"), role='authority')
            assert unready.returncode and 'exact current economic publication required' in unready.stderr
            assert self.get('problem', TARGET, limit=1, cursor=self.cursor)['status'] == 'changed'
            self.checkpoint(lab, case, phase, main, residual)
        elif phase == 'projected':
            assert self.get('receipt', main)['status'] == 'stale'
            assert self.get('economic', main)['status'] == 'stale'
        elif phase == 'corrected':
            self.views[f'{case}-corrected-review-sha256'] = publish(lab, after, 1)
            if self.launch_commit and case == 'ownership':
                from launch_cut import publish_launch_cut
                publish_launch_cut(lab, self.launch, 'corrected')
            value = '7/3' if case == 'ownership' else '13/5'
            self.checkpoint(lab, case, phase, main, residual, plan=correction, value=value, owner=ALPHA)
            scoped = self.views[f'{case}-corrected']['scopedJournals']
            assert [[leg['exact'] for leg in row['legs']] for row in scoped[ALPHA]['history']] == [[value]]
            assert [[leg['exact'] for leg in row['legs']] for row in scoped[BETA]['history']] == [['7/3'], ['-7/3']]
            if case == 'ownership':
                assert query(lab, 'withdraw', 'authority', lit(main), '2') == 't'
                if self.launch_commit:
                    from launch_cut import mark_launch_stale
                    mark_launch_stale(self.launch, lab=lab)
                    publish_launch_cut(lab, self.launch, 'withdrawn')
                self.checkpoint(lab, case, 'withdrawn', main, residual, plan=correction)
                assert self.views[f'{case}-withdrawn']['scopedJournals'] == scoped
            elif self.launch_commit:
                from launch_cut import publish_launch_cut, publish_post_switch_cut
                previous = self.launch['generation']
                self.views['replacement-corrected-predecessor-cut'] = self.check_activation('stale', previous)
                final = publish_launch_cut(lab, self.launch, 'replacement-activated')
                self.views['replacement-final-cut'] = self.check_activation('current', final['generation'],
                                                                           final['receipt']['identity'])
                with self.request('activation-review', {'generation': previous}) as result:
                    assert json.load(result) == {'status': 'changed', 'generation': final['generation']}
                self.checkpoint(lab, case, 'activated', main, residual, plan=correction, value=value, owner=ALPHA)
                assert self.views['replacement-activated']['scopedJournals'] == scoped
                caught_up = publish_post_switch_cut(lab, self.launch)
                self.views['replacement-post-switch-cut'] = self.check_activation('current', caught_up['generation'],
                                                                                 caught_up['receipt']['identity'])
                with self.request('activation-review', {'generation': final['generation']}) as result:
                    assert json.load(result) == {'status': 'changed', 'generation': caught_up['generation']}
                self.checkpoint(lab, case, 'caught-up', main, residual, plan=correction, value=value, owner=ALPHA)
                assert self.views['replacement-caught-up']['scopedJournals'] == scoped


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pg-bin', required=True, type=Path)
    parser.add_argument('--endpoint-file', type=Path)
    parser.add_argument('--control-dir', type=Path)
    parser.add_argument('--launch-review-commit')
    parser.add_argument('--retain-final-read', action='store_true')
    args = parser.parse_args()
    if (args.endpoint_file is None) != (args.control_dir is None):
        parser.error('endpoint file and control directory must be provided together')
    if args.control_dir and (args.control_dir.is_symlink() or not args.control_dir.is_dir() or any(args.control_dir.iterdir())):
        parser.error('control directory must be an existing empty owned directory')
    if args.launch_review_commit and not re.fullmatch(r'[0-9a-f]{40}', args.launch_review_commit):
        parser.error('launch review requires an exact source commit')
    if args.retain_final_read and not (args.launch_review_commit and args.control_dir):
        parser.error('retained final reads require the controlled native launch')

    def stop(_signal, _frame):
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    with ExitStack() as resources:
        review = Rehearsal(resources, args.endpoint_file, args.control_dir, args.launch_review_commit)

        def initialize(lab):
            review.reader = install_reader(lab)

        summary = exercise(args.pg_bin, initialize=initialize, observe=review.observe, resources=resources,
                            replacement_intake=review.replacement_intake if args.launch_review_commit else None)
        if args.launch_review_commit:
            summary['launchCut'] = review.launch['launch_evidence']
        print(json.dumps({**summary, 'nativeViews': review.views}, sort_keys=True, indent=2), flush=True)
        if args.retain_final_read:
            Event().wait()


if __name__ == '__main__':
    main()
