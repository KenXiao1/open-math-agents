#!/usr/bin/env python3
"""Clean archive's tiny fixed-only PG test, not the independently reviewed live trial."""
from fractions import Fraction
from hashlib import sha256
import argparse
import json
from pathlib import Path
import subprocess
import os
from portable import HOME,Local,call,jlit,lit,pin

ENV_GATE='lts.proposed-fictional-integrated-rc/1'
PUBLIC_DOMAIN='fixture:partial-domain'
PUBLIC_SCOPE='fixture:partial-x-y-scope'
PUBLIC_WORK='fixture:partial-x-y'
PUBLIC_PEOPLE=('fixture:dee','fixture:bao','fixture:empty')
PHASE_SQL=('rc-ledger.sql','rc-coordination.sql','rc-domains.sql')


def require(test,msg):
    if not test:raise RuntimeError('portable fixed conformance: '+msg)


def rc(name,*args):
    return 'select scoringrc.'+name+'('+','.join(args)+');'


def frozen(name):
    cap=json.loads((HOME/'RC-CAPSULE.json').read_text(encoding='ascii'))
    require(cap['profile']==ENV_GATE and cap['posting'] is False and cap['publication']=='HOLD','capsule profile')
    path=HOME/name
    require(path.is_file() and not path.is_symlink() and path.resolve()==path,'not regular archive source')
    b=path.read_bytes()
    require(sha256(b).hexdigest()==cap['exactPaths'][name],'integrity mismatch: '+name)
    return b.decode('utf-8')


def install(lab):
    for phase in PHASE_SQL:
        lab.query(frozen('sql/'+phase),role='admin')
    native=lab.query("select (to_regnamespace('contribution_points_v1') is null and to_regnamespace('lts_automated_points') is null);",role='admin')
    require(native=='t','native ledger must remain absent')


def fixture_numeric():
    # Sole fixed integer-backed native demo; use actual inherited frozen exact scorer.
    frozen('fixture-score-rc-native.mjs')
    env={'PATH':os.environ.get('PATH',os.defpath),'TZ':'UTC','LC_ALL':'C'}
    v=subprocess.run(['node',str(HOME/'fixture-score-rc-native.mjs')],env=env,check=True,timeout=10,capture_output=True,text=True)
    data=json.loads(v.stdout)
    require(data.get('scope')==PUBLIC_SCOPE and data.get('value')==200 and data.get('posting') is False,'native fixed score differed')
    return data


def boot_native(lab):
    x=fixture_numeric()
    d,s,w=PUBLIC_DOMAIN,PUBLIC_SCOPE,PUBLIC_WORK
    a,b,_=PUBLIC_PEOPLE
    lab.seed(d,s)
    for p in PUBLIC_PEOPLE: lab.ctl('new_participant','setup',lit(p))
    cover={'reserved':x['atoms'],'supported':x['atoms'],'unresolved':[],'unsupported':[],'coverage_digest':x['coverage']}
    change=dict(scope=s,work=w,workPredecessor=None,economicGroup=w,category='A01',policy=x['policy'],
      comparison=x['comparison'],source=x['source'],support=cover,visibility=True,
      rule=dict(kind='sealed-endpoint',currency='fictional-minor-v1',evidence=pin(['rc capsule static native example',x]),
                entries=[dict(atoms=[],minor=0),dict(atoms=x['atoms'],minor=200)]),
      valuation=dict(valued=x['atoms'],minor=200,measurement=x['coverage'],effectAllocations=None),
      allocations={a:200},roles=[dict(participant=a,role='author',atoms=x['atoms'],evidence=x['source']),
          dict(participant=b,role='observer',atoms=x['atoms'],evidence=x['comparison'])],
      routes=[dict(id='fixture:portable-rc-native-route',status='supported',atoms=x['atoms'],seal=x['coverage'])])
    checkpoint=dict(cut=x['cut'],predecessor=None,complete=True,evidence=x['coverage'],coverageByWork={w:cover})
    command=dict(id='fixture:portable-rc-native-book',kind='book',domain=d,predecessor=None,scopePredecessors={s:None},
           changes=[change],supportCheckpoint=checkpoint,authorityBasis=pin(['fixed portable rc native basis',x]))
    lab.ctl('qualify','qualification',jlit(command));lab.ctl('approve','authority',jlit(command))
    answer=lab.write('apply','writer',command)
    require(answer['posting'] is False and answer['head']==command['id'],'native fixture cannot post')
    lab.publish(d,command['id'],s)
    return d,s,w,PUBLIC_PEOPLE


def exercise(pg):
    """Fixed fictional exact $2/3 split $1/3 + $1/3, no quote ingress or discretionary allocation."""
    with Local(pg) as lab:
        install(lab); domain,scope,work,people=boot_native(lab)
        two=people[:2]
        f=lab.read(domain,scope,two[1]);require(f['status']=='current' and f['records'][0]['work']==work,'inherited real read')
        exact_effect='fixture:portable-rc-demo-effect'; frame=pin(['bounded purely fictional extra frame']); policy=pin(['no conversion'])
        pscope='fictional:portable-rc'; owner='fixture:portable-rc-scope-owner'; atom=pin(['separate new fictional atom, not V5 work'])
        for p in two:
            require(lab.query(rc('new_person',lit(p)),role='setup')=='t','enrolled immutable fictional participant')
        args=[lit(x) for x in (exact_effect,frame,policy,pscope,owner)]+['array['+lit(atom)+']::text[]']
        require(lab.query(rc('enroll_effect',*args),role='setup')=='t','enroll fixed unrelated effect')
        q=dict(quote_id=pin(['safe bounded exact packaging smoke']),effect_id=exact_effect,frame_id=frame,policy_id=policy,
          scope=pscope,purpose='fictional-nonposting',operation='establish',revision='r1',baseline='0/1',successor='2/3',delta='2/3',
          before_state=None,after_state=pin(['safe exact after cut']),atoms=[atom],supported_atoms=[atom],
          source='independent-typed-arithmetic-controls')
        c=dict({k:q[k] for k in ('effect_id','frame_id','policy_id','scope','revision','quote_id','operation')},
          command_id='fixture:portable-rc-demo-command',owner_authority=owner,allocation_authority='fixture:bounded-fixed-smoke-allocation',
          quote_sha256=pin(q),expected_predecessor=None,allocations={a:'1/3' for a in two},support_status='accrued')
        unapproved=lab.outcome(rc('apply',jlit(c)),role='writer')
        require(unapproved.returncode!=0 and 'exact independent accounting approval unavailable' in unapproved.stderr,'unapproved command not refused')
        require(lab.query(rc('qualify_quote',jlit(q)),role='qualification')=='t','exact fixed quote')
        require(lab.query(rc('approve',jlit(c)),role='authority')=='t','exact fixed command')
        applied=json.loads(lab.query(rc('apply',jlit(c)),role='writer'))
        require(applied['posted'] is False and applied['official_points'] is None,'no official posting')
        get=lambda revision='r1':json.loads(lab.query(rc('read_effect',lit(exact_effect),lit(revision),'null'),role='reader'))
        require(get()=={'serve_status':'projection_pending'},'stale committed projection withheld')
        ctx=[lit(exact_effect),lit(c['command_id']),'0']
        premature=lab.outcome(rc('project',*ctx),role='projection')
        require(premature.returncode!=0,'projection writer lacks independent approval')
        require(lab.query(rc('approve_projection',*ctx),role='authority')=='t','current exact projection authority')
        lab.query(rc('project',*ctx),role='projection')
        current=get()
        require(current['serve_status']=='current' and get('r0')=={'serve_status':'stale_revision'},'revision-bound read')
        require(current['collective_exact']=='2/3' and current['genuine_earned'] is None and current['posted'] is False,'nonposting exact result')
        expected=[{'participant_id':a,'accrued_exact':'1/3','whole_accrued':'0','fractional_carry':'1/3',
                   'authorized_realization':'0/1','posted':False} for a in sorted(two)]
        require(current['participants']==expected,'separate whole and exact carry')
        total=sum((Fraction(l['exact']) for h in current['history'] for l in h['legs']),Fraction(0))
        require(total==Fraction(2,3) and len(current['history'])==1,'exact journal reconciliation')
        retry=json.loads(lab.query(rc('apply',jlit(c)),role='writer'))
        require(retry==applied and get()==current,'same body is idempotent and does not add signed legs')
        lab.restart()
        require(get()==current,'stop/start preserves exact authorized state')
        return {'profile':'lts.portable.rc-fixed-control/1','posting':False,'officialPoints':None,
                'pg':lab.version,'actualOverlays':[*lab.applied,*PHASE_SQL],
                'nativeEconomicSchemaInstalled':False,'separateFrozenV5Read':True,'bareWriterRefused':True,
                'projectionWriterNeedsExactApproval':True,'currentRevisionBound':True,'exactRetry':True,'restartExact':True,
                'fractionalCollective':current['collective_exact'],'currentParticipants':current['participants'],
                'sameLaneSignedLegTotal':'2/3','scorerToLedgerPrivateTrial':False,'linkedTopologyQualifiedHere':False}


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--pg-bin',type=Path,required=True)
    a=cli.parse_args()
    print(json.dumps(exercise(a.pg_bin),sort_keys=True,indent=2))
