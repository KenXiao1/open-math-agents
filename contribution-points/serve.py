"""Optional explicit nonposting Next preview, owned fixture only, no generic submission surface."""
from __future__ import annotations
import argparse
from hashlib import sha256
from hmac import compare_digest
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import socket
import subprocess
import threading
import time
from urllib.parse import parse_qs,urlsplit

from portable import HOME,Local,call,jlit,lit,pin,fixture

REVIEW="/contributions/scoring-replay-lab/review"
API="/api/scoring-replay-lab/review"
R=dict(next='16.4.6',react='19.3.1',typescript='5.8.3',**{'react-dom':'19.3.1'})
FIELDS={'scope','participant','alias','channel','cursor','limit','work','view','mode','revision'}
VIEWS={'works','journal','movements','roles'}
MODES={'current-membership','all-assertions'}
def boot(lab):
    x,(book,ownership,_),(a,b)=fixture()
    d=book['domain'];s=x['scope']; w=book['changes'][0]['work']
    assert {'roles_history.sql','overlay.sql'}<=set(lab.applied)
    lab.seed(d,s)
    for person in (a,b):lab.ctl('new_participant','setup',lit(person))
    for p in (book,ownership):
        lab.ctl('qualify','qualification',jlit(p))
        lab.ctl('approve','authority',jlit(p))
        lab.write('apply','writer',p)
        lab.publish(d,p['id'],s)
    return d,s,w,(a,b)
def default_blob(state):
    return {'status':state,'records':[],'cursor':None,'posting':False,'officialPoints':None}
def local_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port=s.getsockname()[1]
    if not 1000<=port<=65535:raise RuntimeError('invalid loopback port')
    return port
def run(args):
    with Local(args.pg_bin) as lab:
        d,s,w,people=boot(lab)
        envhome=lab.home/'next-home'
        envhome.mkdir()
        site=lab.home/'next-stage'
        vendor=args.node_modules.resolve(strict=True)
        for package,v in R.items():
            package_json=json.loads((vendor/package/'package.json').read_text())
            if package_json['version']!=v:raise ValueError('incorrect installed offline dependency '+package)
        for package in ('@types/node','@types/react'):
            if not (vendor/package/'index.d.ts').is_file():raise ValueError('missing installed offline type dependency '+package)
        node=(args.node.resolve(strict=True) if args.node else shutil.which('node'))
        if not node:raise ValueError('preinstalled Node executable is required')
        shutil.copytree(HOME/'website',site,ignore=shutil.ignore_patterns('node_modules','.next','*.log','.npmrc'))
        (site/'node_modules').symlink_to(vendor,target_is_directory=True)
        lib=site/'lib/scoring-replay-lab'
        shutil.copytree(HOME/'engine',lib/'policy-engine')
        shutil.copytree(HOME/'fractional',lib/'fractional')
        capability=secrets.token_hex(32);viewer=secrets.token_hex(32)
        boot_key=secrets.token_hex(32)
        consumed=False
        cursors={}
        mutex=threading.Lock()
        app_port=local_port()
        display=f'http://127.0.0.1:{app_port}'
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*_):pass
            def reply(self,status,data):
                b=json.dumps(data,ensure_ascii=True,separators=(',',':')).encode('ascii')
                self.send_response(status)
                self.send_header('Cache-Control','private, no-store, max-age=0')
                self.send_header('Referrer-Policy','no-referrer')
                self.send_header('Content-Type','application/json; charset=utf-8')
                self.send_header('Content-Length',str(len(b)))
                self.end_headers();self.wfile.write(b)
            def do_GET(self):
                nonlocal consumed
                self.connection.settimeout(4)
                url=urlsplit(self.path)
                if self.headers.get('Host')!=f'127.0.0.1:{self.server.server_port}' or len(self.path)>2300:
                    return self.reply(403,default_blob('unauthorized'))
                try:query=parse_qs(url.query,keep_blank_values=True,strict_parsing=True,max_num_fields=12)
                except ValueError:return self.reply(400,default_blob('invalid-request'))
                if url.path=='/open':
                    with mutex:
                        if consumed or list(query)!=['ticket'] or len(query['ticket'])!=1 or not compare_digest(query['ticket'][0],boot_key):
                            return self.reply(403,default_blob('unauthorized'))
                        consumed=True
                    self.send_response(303)
                    self.send_header('Set-Cookie','lts_partial_lifecycle='+viewer+'; HttpOnly; SameSite=Strict; Path=/')
                    self.send_header('Cache-Control','private, no-store, max-age=0')
                    self.send_header('Referrer-Policy','no-referrer')
                    self.send_header('Location',display+REVIEW+'?scope='+s)
                    self.send_header('Content-Length','0')
                    self.end_headers()
                    return
                if url.path!='/review' or not compare_digest(self.headers.get('Authorization',''),'Bearer '+capability) or \
                   not compare_digest(self.headers.get('x-lts-partial-session',''),viewer):
                    return self.reply(403,default_blob('unauthorized'))
                if set(query)-FIELDS or any(len(v)!=1 for v in query.values()):
                    return self.reply(400,default_blob('invalid-request'))
                q={a:query.get(a,[None])[0] for a in FIELDS}
                v=q['view'] or 'works';mode=q['mode'] or 'current-membership'
                p=q['participant']
                if q['alias'] is not None or q['revision'] is not None or q['channel'] is not None:
                    return self.reply(200,default_blob('identity-unresolved'))
                if p is not None and p not in people:return self.reply(200,default_blob('identity-unresolved'))
                if q['scope'] is not None and q['scope']!=s:return self.reply(200,default_blob('scope-unavailable'))
                if q['work'] is not None and q['work']!=w:return self.reply(200,default_blob('record-not-available'))
                if v not in VIEWS or mode not in MODES or q['limit'] not in {str(n) for n in range(1,21)}:
                    return self.reply(200,default_blob('invalid-request'))
                signature=pin({k:a for k,a in q.items() if k!='cursor'})
                with mutex:
                    prior=cursors.get(q['cursor'])
                    if q['cursor'] is not None and (not prior or prior[0]!=signature):
                        return self.reply(200,default_blob('stale-cursor'))
                sub='null::jsonb' if prior is None else jlit(prior[1])
                sql='select scoring5_roles.read_history('+','.join([lit(d),lit(q['scope']),lit(p),lit('fixture:portable-reviewer'),
                    q['limit'],sub,lit(q['work']),lit(v),lit(mode),lit(pin(['fixed-portable-no-alias',people]))])+');'
                try:
                    result=json.loads(lab.query(sql,role='reader'))
                except Exception:return self.reply(503,default_blob('unavailable'))
                if result['cursor'] is not None:
                    token=secrets.token_hex(20)
                    with mutex:
                        if len(cursors)>=256:cursors.pop(next(iter(cursors)))
                        cursors[token]=(signature,result['cursor'])
                    result['cursor']=token
                return self.reply(200,result)
        with ThreadingHTTPServer(('127.0.0.1',0),Handler) as broker:
            broker.daemon_threads=True
            thread=threading.Thread(target=broker.serve_forever,daemon=True);thread.start()
            broker_url='http://127.0.0.1:'+str(broker.server_port)
            env={**lab.base,'PATH':os.environ.get('PATH',os.defpath),'HOME':str(envhome),
              'CI':'1','npm_config_offline':'true','npm_config_audit':'false','npm_config_fund':'false',
              'NEXT_TELEMETRY_DISABLED':'1','LTS_PRIVATE_V5_REVIEW':'1','LTS_PRIVATE_PARTIAL_LIFECYCLE':'1','LTS_PRIVATE_REPLAY_LAB':'1',
              'LTS_REPLAY_APP_ORIGIN':display,'LTS_REPLAY_NEXT_LOOPBACK_CANONICAL':'1',
              'LTS_PARTIAL_SERVICE_ORIGIN':broker_url,'LTS_PARTIAL_SERVICE_CAPABILITY':capability,
              'LTS_V5_SIMULATOR_FIXTURE_SCOPE':s}
            with (lab.home/'next.log').open('wb') as log:
                proc=subprocess.Popen([node,str(vendor/'next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port',str(app_port),'--webpack'],
                     env=env,cwd=site,stdin=subprocess.DEVNULL,stderr=log,stdout=log,start_new_session=True)
                def req(path,auth=False):
                    c=HTTPConnection('127.0.0.1',app_port,timeout=12)
                    try:
                        c.request('GET',path,headers={'Host':f'127.0.0.1:{app_port}',
                                  **({'Cookie':'lts_partial_lifecycle='+viewer} if auth else {})})
                        r=c.getresponse();return r.status,r.read(1_500_000)
                    finally:c.close()
                try:
                    for _ in range(100):
                        if proc.poll() is not None:raise RuntimeError('local Next exited before readiness')
                        try:
                            code,page=req(REVIEW+'?scope='+s)
                            if code==200 and b'fictional' in page.lower():break
                        except OSError:pass
                        time.sleep(.20)
                    else:raise RuntimeError('local Next readiness timeout')
                    assert req(API+'?scope='+s)[0]==403
                    code,q=req(API+'?scope='+s,True)
                    assert code==200 and json.loads(q)['records'][0]['work']==w and json.loads(q)['posting'] is False
                    code,q=req(API+'/simulate?scenario=rounding',True)
                    assert code==200 and json.loads(q)['status']=='bounded-proposal' and json.loads(q)['officialPoints'] is None
                    if args.verify_only:
                        print('PASS: actual loopback Next/API/PG and fixed simulator; no browser rendering claim')
                    else:
                        print('Private one-time local review: '+broker_url+'/open?ticket='+boot_key,flush=True)
                        while proc.poll() is None:time.sleep(.4)
                finally:
                    if proc.poll() is None:
                        os.killpg(proc.pid,signal.SIGTERM)
                        try:proc.wait(timeout=10)
                        except subprocess.TimeoutExpired:
                            os.killpg(proc.pid,signal.SIGKILL);proc.wait(timeout=4)
                    broker.shutdown()
if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('--pg-bin',type=Path,required=True)
    a.add_argument('--node-modules',type=Path,required=True,help='existing exact local offline dependencies')
    a.add_argument('--node',type=Path,help='existing compatible Node executable; default is current PATH')
    a.add_argument('--verify-only',action='store_true',help='check actual Next routes and PG without a browser')
    n=a.parse_args()
    try:run(n)
    except KeyboardInterrupt:raise SystemExit(130)
