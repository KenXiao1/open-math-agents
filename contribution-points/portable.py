"""Portable, bounded checkout-free PG lab. This controller never takes a caller plan or DSN."""
from __future__ import annotations
from copy import deepcopy
from hashlib import sha256
from pathlib import Path
import json
import os
import re
import secrets
import signal
import socket
import subprocess
import tempfile
import time

if not __debug__: raise RuntimeError('optimized Python mode is not supported')
HOME=Path(__file__).resolve().parent
DB='portable_fiction_only'
ROLES=('setup','qualification','authority','writer','projection','reader')
OWNER='portable_owner'
V4='aed26013fbd527db3e0a79a4620ca7067f9c5c9c253054a67757f957c344556b'
def raw(data):
    return json.dumps(data,sort_keys=True,ensure_ascii=True,allow_nan=False,separators=(',',':')).encode('ascii')
def pin(data):
    return sha256(raw(data)).hexdigest()
def lit(v):
    if v is None: return 'null'
    return "convert_from(decode('"+v.encode().hex()+"','hex'),'UTF8')"
def jlit(v):
    return lit(raw(v).decode('ascii'))+'::jsonb'
def call(name,*a):
    return f"select scoring4.{name}("+','.join(a)+");"
class Local:
    def __init__(self,pg_dir):
        self.pg=Path(pg_dir).resolve(strict=True)
        for t in ('postgres','initdb','psql'):
            if not (self.pg/t).is_file(): raise ValueError(f'PG 16.16 prerequisite missing: {t}')
        self.tmp=None
        self.proc=None
        self.log=None
    def __enter__(self):
        if hasattr(os,'geteuid') and os.geteuid()==0:raise ValueError('run as unprivileged user')
        self.tmp=tempfile.TemporaryDirectory(prefix='lts-portable-v5-fictional-')
        self.home=Path(self.tmp.name).resolve()
        self.data=self.home/'cluster'
        self.log=(self.home/'postgres.log').open('ab')
        self.base={'PATH':os.defpath,'TZ':'UTC','HOME':str(self.home),'LC_ALL':'C',
                   'PGSSLMODE':'disable','PGCONNECT_TIMEOUT':'2','PGAPPNAME':'lts-portable-fictional',
                   'PGOPTIONS':'-c statement_timeout=15000 -c idle_in_transaction_session_timeout=10000'}
        self.passwords={x:secrets.token_urlsafe(27) for x in ('admin',*ROLES)}
        try:
            self.version=subprocess.run([self.pg/'postgres','--version'],env=self.base,check=True,capture_output=True,text=True,timeout=10).stdout.strip()
            if not re.match(r'^postgres \(PostgreSQL\) 16\.16\b',self.version): raise ValueError('requires exact compatible PostgreSQL 16.16')
            pw=self.home/'initpw'
            with open(pw,'x',opener=lambda p,f:os.open(p,f,0o600)) as f: f.write(self.passwords['admin']+'\n')
            try:
                subprocess.run([self.pg/'initdb','--no-locale','--encoding=UTF8','--auth=scram-sha-256',
                                '--pwfile',pw,'-U',OWNER,'-D',self.data],env=self.base,check=True,capture_output=True,timeout=45)
            finally:pw.unlink(missing_ok=True)
            with socket.socket() as s:
                s.bind(('127.0.0.1',0))
                self.port=s.getsockname()[1]
            self._start()
            self.query('create database '+DB+';',role='admin',db='postgres')
            script=''.join("create role l3_"+r+" login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password '"+
                self.passwords[r]+"';" for r in ROLES)
            script+=f"revoke connect,temporary on database {DB} from public; grant connect on database {DB} to "+','.join('l3_'+r for r in ROLES)+';'
            self.query(script,role='admin')
            # Production/native writer schemas are deliberately never installed.
            src=(HOME/'sql/ledger.sql').read_bytes()
            if sha256(src).hexdigest()!=V4:raise ValueError('frozen private fictional SQL pin mismatch')
            self.query(src.decode(),role='admin')
            paths=[HOME/'sql/overlay.sql',HOME/'sql/roles_history.sql']
            require=json.loads((HOME/'CAPSULE.json').read_text())
            self.applied=[]
            for path in paths:
                if path.name not in require['approved_sql']: continue
                b=path.read_bytes()
                if sha256(b).hexdigest()!=require['approved_sql'][path.name]:
                    raise ValueError('unrecognized separately pinned overlay: '+path.name)
                self.query(b.decode(),role='admin')
                self.applied.append(path.name)
            self.query(call('configure_cursor',lit(secrets.token_hex(32))),role='setup')
            return self
        except BaseException:
            self.__exit__()
            raise
    def _start(self):
        self.proc=subprocess.Popen([self.pg/'postgres','-D',self.data,'-p',str(self.port),'-h','127.0.0.1',
                '-c','unix_socket_directories=','-c','log_connections=off','-c','max_connections=14',
                '-c','shared_buffers=16MB','-c','fsync=on','-c','synchronous_commit=on'],
            env=self.base,stdout=self.log,stderr=self.log)
        for _ in range(90):
            if self.proc.poll() is not None: raise RuntimeError('owned disposable PostgreSQL exited before readiness')
            state=self.outcome("select current_database() || '|' || current_user || '|' || host(inet_server_addr());",role='admin',db='postgres')
            if state.returncode==0:
                if state.stdout.strip()!=f'postgres|{OWNER}|127.0.0.1':raise RuntimeError('unexpected database peer')
                return
            time.sleep(.025)
        raise RuntimeError('owned database readiness timeout')
    def stop(self):
        if self.proc is not None and self.proc.poll() is None:
            self.proc.terminate()
            try:self.proc.wait(timeout=12)
            except subprocess.TimeoutExpired:
                self.proc.kill();self.proc.wait(timeout=6)
        self.proc=None
    def restart(self):
        self.stop();self._start()
    def __exit__(self,*_):
        try:self.stop()
        finally:
            if self.log:self.log.close()
            if self.tmp:self.tmp.cleanup()
    def outcome(self,sql,role='reader',db=DB):
        if role not in ('admin',*ROLES) or db not in (DB,'postgres'):raise ValueError('invalid fixed lab target')
        env={**self.base,'PGHOST':'127.0.0.1','PGPORT':str(self.port),'PGDATABASE':db,
             'PGUSER':OWNER if role=='admin' else 'l3_'+role,'PGPASSWORD':self.passwords[role]}
        return subprocess.run([self.pg/'psql','-X','-w','-qAt','--set=ON_ERROR_STOP=1','--set=VERBOSITY=terse'],input=sql,
            env=env,capture_output=True,text=True,timeout=35)
    def query(self,sql,role='reader',db=DB):
        r=self.outcome(sql,role,db)
        if r.returncode:raise RuntimeError('confined postgres refused an expected lab action: '+r.stderr[-360:])
        return r.stdout.strip()
    def json(self,name,role,*a):
        return json.loads(self.query(call(name,*a),role=role))
    def ctl(self,name,role,*a):
        if self.query(call(name,*a),role=role)!='t': raise AssertionError('lab SQL expected exact transition')
    def publish(self,d,id_,scope):
        heads={scope:id_} if isinstance(scope,str) else scope
        self.ctl('authorize_publication','authority',lit(d),lit(id_),jlit(heads))
        return self.json('project','projection',lit(d),lit(id_),jlit(heads))
    def read(self,d,s,member=None):
        return self.json('history','reader',lit(d),lit(s),lit(member),lit('fixture:portable-reader'),'20','null::jsonb','null')
    def write(self,kind,role,p):
        return self.json(kind,role,jlit(p))
    def seed(self,d,s):
        self.ctl('new_domain','setup',lit(d))
        self.ctl('new_scope','setup',lit(s),lit(d))

def score():
    # The only scorable vector in the portable demonstration. No imports from cwd.
    env={'PATH':os.environ.get('PATH',os.defpath),'TZ':'UTC','LC_ALL':'C'}
    c=subprocess.run(['node',str(HOME/'fixture-score.mjs')],env=env,check=True,timeout=10,capture_output=True,text=True)
    s=json.loads(c.stdout)
    assert s['profile']=='portable-fixed-only/1' and s['posting'] is False and s['officialPoints'] is None and s['minor']==200
    return s
def fixture():
    x=score(); scope=x['scope']; d='fixture:portable-domain'; work='fixture:portable-work'
    author='fixture:portable-author'; reviewer='fixture:portable-observer'
    claim={'reserved':x['atoms'],'supported':x['atoms'],'unresolved':[],'unsupported':[],'coverage_digest':x['coverage']}
    c=dict(scope=scope,work=work,workPredecessor=None,economicGroup=work,category='A01',policy=x['policy'],
      comparison=x['comparison'],source=x['source'],support=claim,visibility=True,
      rule=dict(kind='sealed-endpoint',currency='fictional-minor-v1',evidence=pin(['fixed-tier-only',x]),
                entries=[dict(atoms=[],minor=0),dict(atoms=x['atoms'],minor=x['minor'])]),
      valuation=dict(valued=x['atoms'],minor=x['minor'],measurement=x['coverage'],effectAllocations=None),
      allocations={author:x['minor']},
      roles=[dict(participant=author,role='author',atoms=x['atoms'],evidence=x['source']),
             dict(participant=reviewer,role='observer',atoms=x['atoms'],evidence=x['comparison'])],
      routes=[dict(id='fixture:portable-support',status='supported',atoms=x['atoms'],seal=x['coverage'])])
    state=dict(cut=x['cut'],predecessor=None,complete=True,evidence=x['coverage'],coverageByWork={work:claim})
    b=dict(id='fixture:portable-book',kind='book',domain=d,predecessor=None,scopePredecessors={scope:None},
           changes=[c],supportCheckpoint=state,authorityBasis=pin(['fixed-fic-only',x]))
    cb=deepcopy(c); cb.update(workPredecessor=b['id'],allocations={author:125,reviewer:75})
    owned=dict(id='fixture:portable-owning',kind='ownership',domain=d,predecessor=b['id'],scopePredecessors={scope:b['id']},
               changes=[cb],supportCheckpoint=None,authorityBasis=pin(['fixed-and-separate-fictional-allocation',x]))
    ds='fixture:portable-duplicate-scope'; dd='fixture:portable-duplicate-domain'; dw='fixture:portable-duplicate-work'
    cd=deepcopy(c);cd.update(scope=ds,work=dw,economicGroup=dw,category='D10')
    duplicate=dict(id='fixture:portable-same-atom-control',kind='book',domain=dd,predecessor=None,scopePredecessors={ds:None},
        changes=[cd],supportCheckpoint={**state,'coverageByWork':{dw:claim}},authorityBasis=pin(['fixture-only-duplicate-control',x]))
    return x,(b,owned,duplicate), (author,reviewer)
def run_calibrated_lab(pg_bin):
    x,(book,own,dupe),people=fixture()
    d,s=book['domain'],x['scope']
    amount=x['minor']
    with Local(pg_bin) as lab:
        lab.seed(d,s);lab.seed(dupe['domain'],next(iter(dupe['scopePredecessors'])))
        for person in people:lab.ctl('new_participant','setup',lit(person))
        bare=lab.outcome(call('apply',jlit(book)),'writer')
        assert bare.returncode!=0 and 'no exact active authority' in bare.stderr
        for p in (book,own,dupe):
            lab.ctl('qualify','qualification',jlit(p))
            lab.ctl('approve','authority',jlit(p))
        first=lab.write('apply','writer',book)
        lag=lab.read(d,s)
        assert not lag['records'] and lag['status']=='projection-lag'
        lab.publish(d,book['id'],s)
        r=lab.read(d,s)
        assert r['status']=='current' and len(r['records'])==1 and r['records'][0]['economic']['authorizedCurrent']=={people[0]:str(amount)}
        lab.write('apply','writer',own); lab.publish(d,own['id'],s)
        got=lab.read(d,s)
        roles=lab.read(d,s,people[1])
        assert got['records'][0]['economic']['authorizedCurrent']=={people[0]:'125',people[1]:'75'}
        assert roles['records'][0]['contributors']==[book['changes'][0]['roles'][1]]
        counts=lambda: lab.query('select count(*) from scoring4.movements;',role='admin')
        n=counts(); assert n=='4'
        assert lab.write('apply','writer',own)['replay'] is True and counts()==n
        err=lab.outcome(call('apply',jlit(dupe)),'writer')
        assert err.returncode!=0 and 'canonical effect already reserved' in err.stderr and counts()==n
        performed=[]
        if 'overlay.sql' in lab.applied:
            late='fixture:portable-unpriced';sl='fixture:portable-later-scope'; wl='fixture:portable-later-work'
            atom=pin(['new exact fixture output',wl])
            cover={'reserved':[atom],'supported':[atom],'unresolved':[],'unsupported':[],'coverage_digest':pin([atom])}
            c=deepcopy(book['changes'][0])
            c.update(scope=sl,work=wl,economicGroup=wl,source=pin(['new unpriced standalone']),
                support=cover,rule=None,valuation=None,allocations={},
                roles=[{'participant':late,'role':'researcher','atoms':[atom],'evidence':pin([late,atom])}],
                routes=[{'id':'fixture:portable-new-route','status':'supported','atoms':[atom],'seal':pin(['route',atom])}])
            cut={'cut':pin(['second bounded source cut',wl]),'predecessor':book['supportCheckpoint']['cut'],
                 'complete':True,'evidence':pin(['bounded completeness fiction',wl]),'coverageByWork':{wl:cover},
                 'introducedScopes':[sl],'participants':[late],'links':[],'holds':[],'resolveHolds':[]}
            e={'id':'fixture:portable-expand','kind':'expand','domain':d,'predecessor':own['id'],'scopePredecessors':{sl:None},
               'changes':[c],'supportCheckpoint':cut,'authorityBasis':pin(['portable local fixed evidence fixture',cut])}
            lab.ctl('qualify','qualification',jlit(e));lab.ctl('approve','authority',jlit(e))
            assert lab.write('apply','writer',e)['posting'] is False
            assert lab.read(d,s)['status']=='projection-lag'
            lab.publish(d,e['id'],{s:own['id'],sl:e['id']})
            got=lab.read(d,s)
            r=lab.read(d,sl,late)
            assert got['records'][0]['economic']['authorizedCurrent']=={people[0]:'125',people[1]:'75'}
            assert r['records'][0]['economic']['authorizedCurrent'] is None and r['records'][0]['contributors']==c['roles']
            assert counts()==n
            performed.append('late-unpriced-effect-preserves-other-scope')
        if 'roles_history.sql' in lab.applied:
            work=book['changes'][0]['work']; claim=book['changes'][0]['roles'][1]
            role_cut='fixture:portable-factual-role-correction'
            slot=lab.query('select scoring5_roles.slot('+jlit(claim)+');',role='admin')
            role=dict(id=role_cut,domain=d,scope=s,work=work,accountingCut=got['publicationCut'],workHead=own['id'],
                rolePredecessor=None,eventPredecessor=None,slot=slot,previous=claim,claim={**claim,'role':'reviewer','evidence':pin(['fixed factual review',claim])},
                action='supersede',evidence=pin(['exact independently teachable role-body fixture',claim]))
            lab.query('select scoring5_roles.qualify('+jlit(role)+');',role='qualification')
            lab.query('select scoring5_roles.approve('+jlit(role)+');',role='authority')
            r=json.loads(lab.query('select scoring5_roles.apply('+jlit(role)+');',role='writer'))
            assert r['roleCut']==role_cut and r['posting'] is False and counts()==n
            def history(v='works',cursor=None,ls=20):
                params=[lit(d),lit(s),lit(None),lit('fixture:portable-reader'),str(ls),
                        'null::jsonb' if cursor is None else jlit(cursor),lit(work),lit(v),lit('current-membership'),lit(pin(['fixed no aliases']))]
                return json.loads(lab.query('select scoring5_roles.read_history('+','.join(params)+');',role='reader'))
            assert history()['status']=='authority-unavailable'
            ok=lab.query('select scoring5_roles.authorize_current('+','.join([lit(d),lit(got['publicationCut']),lit(role_cut)])+');',role='authority')
            assert ok=='t'
            a=history()
            assert a['roleCut']==role_cut and a['records'][0]['economic']['authorizedCurrent']=={people[0]:'125',people[1]:'75'}
            assert role['claim'] in a['records'][0]['contributors'] and claim not in a['records'][0]['contributors']
            rows=[];cursor=None
            for _ in range(5):
                result=history('movements',cursor,1)
                assert result['status']=='current'
                rows.extend(result['records']);cursor=result['cursor']
                if cursor is None:break
            assert result['completeAuthorizedScope'] and len(rows)==int(n)
            performed.extend(('role-correction-no-economic-movement','complete-keyset-movement-pages'))
        lab.restart()
        assert lab.read(d,s)==got
        names=lab.query("select rolname from pg_roles where rolname like 'l3_%' order by 1;",role='admin').splitlines()
        assert len(names)==len(ROLES) and all('l3_'+x in names for x in ROLES)
        return {'profile':'lts.portable.lab/1','database':lab.version,'deployed':False,'posting':False,'officialPoints':None,
                'nativeLedgerInstalled':False,'installedOverlays':lab.applied,'extendedChecks':performed,'allSeparateFictionalRoles':True,
                'exactRetryNoNewMovement':True,'restartExact':True,'completeRead':True,'projectionLagWithheld':True,
                'bareWriterRefused':True,'sameEffectRefused':True,'factualRolePreservedDuringOwnership':True,
                'originalCut':first['head'],'currentCut':got['publicationCut'],'journalLegs':int(n),
                'valuation':{'exact':x['observedExact'],'fictionalMinor':amount},'durableAllocation':got['records'][0]['economic']['authorizedCurrent']}
