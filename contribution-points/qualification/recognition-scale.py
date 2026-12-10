"""Measure custody-bounded fictional publication and actual paginated HTTP reads."""
import argparse
from functools import partial
from http.server import HTTPServer
import json
from pathlib import Path
import sys
from threading import Thread
from time import perf_counter
from urllib.parse import urlencode
from urllib.request import build_opener, ProxyHandler, Request

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'recognition-read')]
from portable import Local
from run import Handler, install_reader
from seed import BOOKED, TARGET, UNPRICED, publish, reviewed_demo, seed_demo

SIZES = (8, 32, 128)
LIMIT = 12
PUBLISHED_PAGE_BYTES_LIMIT = 192_000


def walk(address, token, expected_ids, scope='problem', key=TARGET):
    opener = build_opener(ProxyHandler({}))
    wanted = sorted(expected_ids)
    observed, page_ms, sizes = [], [], []
    next_cursor, source_cutoff = None, None
    for _ in range((len(wanted) + LIMIT - 1) // LIMIT):
        query = {'audience': 'public', 'scope': scope, 'key': key, 'limit': LIMIT}
        if next_cursor:
            query['cursor'] = next_cursor
        request = Request(address + '/v1/public-view?' + urlencode(query), headers={'x-lts-local-recognition': token})
        begin = perf_counter()
        with opener.open(request, timeout=5) as response:
            assert response.status == 200 and 'no-store' in response.headers['Cache-Control']
            payload = response.read(PUBLISHED_PAGE_BYTES_LIMIT + 1)
        body = json.loads(payload)
        page_ms.append(round(1000 * (perf_counter() - begin), 3))
        sizes.append(len(payload))
        assert len(payload) <= PUBLISHED_PAGE_BYTES_LIMIT and body['status'] == 'current'
        assert body['scope'] == scope and body['key'] == key and body['complete'] is False
        assert 0 < len(body['records']) <= LIMIT and len(body['support']) <= LIMIT
        if source_cutoff is None:
            source_cutoff = body['cutoff']
        assert body['cutoff'] == source_cutoff
        for record in body['records']:
            observed.append(record['id'])
            assert record['accounting'] == 'unposted' and record['allocation'] == []
            if record['id'] == BOOKED:
                assert record['valuation']['amount'] == '7/3' and record['fictionalAccrual']['amount'] == '7/3'
            else:
                assert record['valuation']['state'] == 'unpriced' and record['valuation']['amount'] is None
                assert record.get('fictionalAccrual') is None
        next_cursor = body['next']
        if next_cursor is None:
            break
        assert len(next_cursor) <= 256
    assert observed == wanted and next_cursor is None
    return {'records': len(observed), 'pages': len(sizes), 'payloadBytes': sum(sizes), 'largestPageBytes': max(sizes), 'pageMs': page_ms}


def measure(pg_bin):
    results = []
    started = perf_counter()
    with Local(pg_bin) as lab:
        reader = install_reader(lab)
        seed_demo(lab)
        setup_seconds = round(perf_counter() - started, 3)
        with HTTPServer(('127.0.0.1', 0), partial(Handler, reader=reader)) as server:
            serving = Thread(target=server.serve_forever, kwargs={'poll_interval': .1}, daemon=True)
            serving.start()
            address = f'http://127.0.0.1:{server.server_port}'
            expected = {BOOKED, UNPRICED}
            previous = 0
            try:
                for count in SIZES:
                    begin = perf_counter()
                    for i in range(previous, count):
                        receipt = f'fictional-scale-{i:04d}'
                        review = reviewed_demo(receipt, f'Fictional scale contribution {i}', (('fixture-author', 'Author'),),
                            'Fictional verified support.', 'Fictional scale review approval.', relation='independent')
                        publish(lab, review, 0)
                        expected.add(receipt)
                    publish_seconds = round(perf_counter() - begin, 3)
                    problem = walk(address, reader.token, expected)
                    account = walk(address, reader.token, expected, 'contributor', 'fixture-author')
                    results.append({'newRecognitions': count - previous, 'totalRecognitions': len(expected),
                        'reviewAndVisibilitySeconds': publish_seconds, 'problem': problem, 'contributor': account})
                    previous = count
                begin = perf_counter()
                lab.restart()
                recovered = walk(address, reader.token, expected)
                recovery_seconds = round(perf_counter() - begin, 3)
            finally:
                server.shutdown()
                serving.join()
        assert lab.query('select count(*) from scoringrc.commands;', role='admin') == '2'
    return {'engine': lab.version, 'population': 'deterministic-fictional-serial', 'posting': False,
        'setupSeconds': setup_seconds, 'workloads': results, 'restartAndReadSeconds': recovery_seconds,
        'recovered': recovered, 'fixtureJournalCommands': 2}


if __name__ == '__main__':
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument('--pg-bin', required=True, type=Path)
    print(json.dumps(measure(options.parse_args().pg_bin), indent=2))
