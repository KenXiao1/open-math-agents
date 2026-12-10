#!/usr/bin/env python3
"""Start the bounded ordinary Next source against a known disposable PG scope.

Reuse exact V5 launcher, preserving its transient auth and loopback safeguards.
The independently authorized live scorer/accounting walkthrough is separate.
"""
from hashlib import sha256
from pathlib import Path
from contextlib import contextmanager
import re
import secrets
import select
import subprocess

HERE=Path(__file__).resolve().parent
V5_WEB='c30ae6b6452bc018f9fecef023dbd36a72b151d79a0d4a0c4d9a29610819319f'

@contextmanager
def historical_sidecar(source,node,lab):
    if source is None:
        yield {}
        return
    key=secrets.token_hex(32)
    with (lab.home/'historical-read.log').open('wb') as log:
        child=subprocess.Popen([node,HERE/'historical-replay/serve-local.mjs',source.absolute()],
            env={**lab.base,'LTS_HISTORICAL_CAPABILITY':key},stdout=subprocess.PIPE,stderr=log,text=True)
        try:
            ready,_,_=select.select([child.stdout],[],[],12)
            origin=child.stdout.readline().strip() if ready else ''
            if not re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{3,4}',origin):
                raise RuntimeError('Exact detached historical replay did not start')
            yield {'LTS_HISTORICAL_READ_ORIGIN':origin,'LTS_HISTORICAL_READ_CAPABILITY':key}
        finally:
            if child.poll() is None:
                child.terminate()
                try:child.wait(timeout=8)
                except subprocess.TimeoutExpired:child.kill();child.wait(timeout=4)
            child.stdout.close()


def replace_once(src,old,new):
    if src.count(old)!=1:raise RuntimeError('exact V5 compatibility anchor differs')
    return src.replace(old,new,1)


def transformed():
    orig=(HERE/'serve.py').read_bytes()
    if sha256(orig).hexdigest()!=V5_WEB:raise RuntimeError('exact V5 launcher bytes differ')
    s=orig.decode('utf-8')
    chunks=re.findall(r'^def boot\(lab\):.*?(?=^def default_blob)',s,re.S|re.M)
    if len(chunks)!=1:raise RuntimeError('missing exact V5 fixture setup hook')
    s=replace_once(s,chunks[0],'def boot(lab):\n    install(lab)\n    return boot_native(lab)\n')
    f='from portable import HOME,Local,call,jlit,lit,pin,fixture'
    s=replace_once(s,f,f+'\nfrom portable_rc import install,boot_native')
    s=replace_once(s,'                    self.send_header(\'Location\',display+REVIEW+\'?scope=\'+s)',
       "                    self.send_header('Location',display+'/contributions/review-preview')")
    s=replace_once(s,"                if q['scope'] is not None and q['scope']!=s:",
       "                if q['scope'] is not None and q['scope'] not in {s,d}:")
    s=replace_once(s,"lit(d),lit(q['scope']),lit(p)","lit(d),lit(None if q['scope']==d else q['scope']),lit(p)")
    s=replace_once(s,"              'LTS_V5_SIMULATOR_FIXTURE_SCOPE':s}",
       "              'LTS_V5_SIMULATOR_FIXTURE_SCOPE':s,'LTS_PRIVATE_RC_UI':'1'}")
    stage="        shutil.copytree(HOME/'fractional',lib/'fractional')"
    s=replace_once(s,stage,stage+'''
        proposal = lib/'rc2-policy'
        proposal.mkdir()
        for module in ('assays.mjs', 'proposed-policy.mjs', 'wire.mjs', 'finite-obligations.mjs', 'category-contracts.mjs',
                       'mathematical-comparators.mjs', 'execution-comparators.mjs', 'review-comparators.mjs'):
            shutil.copyfile(HOME/'scoring-completion-rc/scoring'/module, proposal/module)''')
    broker_context="        with ThreadingHTTPServer(('127.0.0.1',0),Handler) as broker:"
    s=replace_once(s,broker_context,"        with historical_sidecar(args.historical_source,node,lab) as history_env, ThreadingHTTPServer(('127.0.0.1',0),Handler) as broker:")
    process="            with (lab.home/'next.log').open('wb') as log:"
    s=replace_once(s,process,"            env.update(history_env)\n"+process)
    s=replace_once(s,"    n=a.parse_args()","    a.add_argument('--historical-source',type=Path,help='optional exact detached retained observations')\n    n=a.parse_args()")
    s=replace_once(s,"                        print('PASS: actual loopback Next/API/PG and fixed simulator; no browser rendering claim')",'''                        ordinary='/contributions/review-preview'
                        qcode,qhtml=req(ordinary)
                        assert qcode==200 and b'Understand contributions' in qhtml and b'Nothing here was earned' in qhtml
                        assert req(ordinary+'/contributors/bao')[0]==200
                        assert req(ordinary+'/points-guide')[0]==200
                        assert req(ordinary+'/client')[0]==200
                        code,body=req(API+'?scope='+s+'&participant='+people[1]+'&limit=2',True)
                        result=json.loads(body)
                        assert code==200 and result['status']=='current' and result['records'][0]['work']==w
                        route='/api/scoring-replay-lab/ordinary-example?example='
                        assert req(route+'progression')[0]==403
                        code,body=req(route+'progression',True)
                        assert code==503 and json.loads(body)['status']=='unavailable'
                        code,body=req(route+'alternatives',True)
                        assert code==200 and json.loads(body)['officialPoints'] is None
                        code,body=req(route+'proposed-v2',True)
                        rows=json.loads(body)['rows']
                        assert code==200 and [row['after'] for row in rows]==['14/3','7/1']
                        assert req(ordinary+'/history')[0]==200
                        historical='/api/scoring-replay-lab/historical'
                        assert req(historical)[0]==404
                        if args.historical_source:
                            code,body=req(historical,True)
                            result=json.loads(body)
                            assert code==200 and result['profile']=='lts.historical-timeline-read/1'
                            assert result['counts']['inWindow']>0 and result['coverage']['valuation'] is None
                            code,body=req(historical+'?mode=as-known',True)
                            assert code==200 and not json.loads(body)['timeline']
                        print('PASS: clean bounded ordinary Next/HTTP and PostgreSQL; detached progression withheld, no browser-rendering claim')''')
    return s


if __name__=='__main__':
    exec(compile(transformed(),str(HERE/'serve.py'),'exec'),globals())
