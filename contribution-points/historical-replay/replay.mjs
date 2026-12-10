/** Private deterministic historical event replay. No cryptographic or custody
 * endorsement is manufactured by this module; fixture switches are closed.
 * Scope pins are byte commitments, not authority to acquire/serve a record. */
import {createHash} from 'node:crypto';
import {readFileSync,openSync,closeSync,fsyncSync,writeFileSync,renameSync,unlinkSync,statSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {hostname} from 'node:os';
const cap=20000, inputCap=16*1024*1024;
const pubKinds=new Set(['pr-open','pr-revision','pr-landing','pr-closed','source-observation']);
const synthKinds=new Set([...pubKinds,'receipt','checker','math-effect','attribution','correction','withdrawal','restoration','readmission','reduction']);
const realms=new Set(['public-observation','fictional']);
const order=(a,b)=>a<b?-1:a>b?1:0;
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o&&Object.getPrototypeOf(o)===Object.prototype;
const text=(x,n=300)=>typeof x==='string'&&x.length>0&&x.length<=n&&!/[\x00-\x1f\x7f]/.test(x);
const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const semanticBytes=readFileSync(new URL('./frozen-semantic.mjs',import.meta.url));
const semanticSha256='42b0aa710626b4d8140dfc03f8ee4627ddaaba00b9390a0f748f0b9bcb057dfe';
if(createHash('sha256').update(semanticBytes).digest('hex')!==semanticSha256)throw Error('frozen semantic reference integrity HOLD');
const {buildGraph,projectGraph}=await import('data:text/javascript;base64,'+semanticBytes.toString('base64'));

const key=(x)=>Array.isArray(x)?x.map(key):plain(x)?Object.fromEntries(Object.keys(x).sort(order).map(k=>[k,key(x[k])])):x;
const canonical=x=>JSON.stringify(key(x));
const digest=x=>createHash('sha256').update(canonical(x)).digest('hex');
const die=m=>{throw new Error(m)};
const must=(v,m)=>v||die(m);
function ts(v, label) {
  must(typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v),'invalid '+label+' UTC instant');
  const ms=Date.parse(v);
  must(Number.isFinite(ms)&&new Date(ms).toISOString()===(v.includes('.')?v:v.slice(0,-1)+'.000Z'),'invalid '+label+' UTC instant');
  return ms;
}
function interval(o,label) {
 must(plain(o)&&Object.keys(o).length===2&&own(o,'lo')&&own(o,'hi'),'invalid '+label+' interval');
 const lo=o.lo===null?null:ts(o.lo,label);
 const hi=o.hi===null?null:ts(o.hi,label);
 must(lo===null||hi===null||lo<=hi,'reversed '+label+' interval');
 return {lo,hi};
}
function jsonV(x,d=0) {
 must(d<24,'data exceeds depth limit');
 if(x===null||typeof x==='boolean')return;
 if(typeof x==='string'){must(x.length<=100000,'field too large');return}
 if(typeof x==='number'){must(Number.isSafeInteger(x),'data requires safe integral quantities or exact strings');return}
 if(Array.isArray(x)){must(x.length<=2500,'data array too large');x.forEach(v=>jsonV(v,d+1));return}
 must(plain(x)&&Object.keys(x).length<=300,'invalid data');
 for(const [k,v] of Object.entries(x)){must(text(k,300),'bad key');jsonV(v,d+1)}
}
function segment(s) {
 must(plain(s)&&text(s.id)&&realms.has(s.realm)&&plain(s.window),'invalid replay segment');
 const a=ts(s.window.start,'start'),b=ts(s.window.end,'end');must(a<b,'empty replay window');
 must(['verified','missing'].includes(s.baseline)&&['partial','complete'].includes(s.coverage),'explicit baseline and coverage required');
 must(Array.isArray(s.sourcePins)&&s.sourcePins.length<=200&&s.sourcePins.every(x=>typeof x==='string'?hash(x):plain(x)&&text(x.name??x.source)&&hash(x.sha256??x.digest)),'invalid source pins');
 // Real-bearer/custodian signatures are deliberately outside this engineering replay.
 // Public users cannot declare the disposition complete solely by adding JSON fields.
 const realm=s.realm, claimedCoverage=s.coverage, claimedBaseline=s.baseline;
 return {id:s.id,realm,window:{start:s.window.start,end:s.window.end},
   coverage:realm==='public-observation'?'partial':claimedCoverage,
   baseline:realm==='public-observation'?'missing':claimedBaseline,
   sourcePins:[...s.sourcePins.map(x=>typeof x==='string'?x:{name:x.name??x.source,sha256:x.sha256??x.digest})]};
}
function event(raw) {
 must(plain(raw),'invalid event');
 const {id,realm,kind,subject,version=null,attempt=null,eventTime,availableTime,observedAt,predecessor=null,evidence,data={}}=raw;
 must(text(id)&&realms.has(realm)&&synthKinds.has(kind)&&text(subject)&&[version,attempt,predecessor].every(x=>x===null||text(x)),'invalid event identity');
 must(predecessor!==id,'self predecessor');
 interval(eventTime,'event');interval(availableTime,'availability');ts(observedAt,'observation');
 must(Array.isArray(evidence)&&evidence.length>0&&evidence.length<=64&&evidence.every(e=>plain(e)&&text(e.source,2000)&&(e.digest===null||hash(e.digest))),'invalid evidence list');
 jsonV(data);must(plain(data),'event data must be an object');
 const parsed={id,realm,kind,subject,version,attempt,eventTime:{lo:eventTime.lo,hi:eventTime.hi},availableTime:{lo:availableTime.lo,hi:availableTime.hi},observedAt,predecessor,
  evidence:evidence.map(e=>({source:e.source,digest:e.digest})),data};
 if(own(raw,'originalReceiptTime')){interval(raw.originalReceiptTime,'original receipt');parsed.originalReceiptTime={lo:raw.originalReceiptTime.lo,hi:raw.originalReceiptTime.hi}}
 return key(parsed);
}
function envelope(input) {
 must(plain(input)&&Array.isArray(input.events)&&input.events.length<=cap,'invalid or unbounded replay envelope');
 const seg=segment(input.segment), ids=new Map();
 for(const ev of input.events.map(event)) {
   must(ev.realm===seg.realm,'genuine and fictional realms must remain separate');
   const d=digest(ev); if(ids.has(ev.id))must(ids.get(ev.id).d===d,'conflicting immutable event ID: '+ev.id);
   else ids.set(ev.id,{d,ev});
 }
 return {segment:seg,events:[...ids.values()].map(x=>x.ev).sort((a,b)=>order(a.id,b.id))};
}
const same=(a,b)=>a?.subject===b?.subject&&a?.version===b?.version&&a?.attempt===b?.attempt;
const hasPins=e=>e.evidence.every(x=>hash(x.digest));
const syntheticBinding=e=>e.data.authority==='closed-fictional-fixture/v1'&&hasPins(e);
function math(certain,hold) {
 const byId=new Map(certain.map(e=>[e.id,e]));
 const native=[], roots=new Map(), transitions=new Map(), attempted=new Map();
 const uncertain=new Set(), validCheckers=new Set(), visitedTransitions=new Set();
 const emitHold=(id,reason)=>{if(!uncertain.has(id)){hold.push({id,reason});uncertain.add(id)}};
 for(const e of certain) {
  if(e.kind==='checker') {
   const root=byId.get(e.predecessor);
   if(!e.version||!e.attempt||!hash(e.data.context)||!['accepted','rejected','unresolved'].includes(e.data.verdict)||!syntheticBinding(e)||
    root?.kind!=='receipt'||root.subject!==e.subject||root.version!==e.version||!syntheticBinding(root)) {emitHold(e.id,'checker-subject-attempt-or-context-unbound');continue}
   const ak=canonical([e.subject,e.version,e.attempt]);if(!attempted.has(ak))attempted.set(ak,[]);
   attempted.get(ak).push(e);
  }
  if(e.kind==='math-effect')native.push(e);
  if(['withdrawal','correction','restoration','readmission'].includes(e.kind)) {
   if(!transitions.has(e.predecessor))transitions.set(e.predecessor,[]);
   transitions.get(e.predecessor).push(e);
  }
 }
 for(const values of attempted.values()) {
  const identities=new Set(values.map(e=>canonical([e.data.context,e.data.verdict,e.predecessor])));
  if(identities.size!==1){for(const e of values)emitHold(e.id,'contradictory-exact-checker-attempt');continue}
  for(const e of values)if(e.data.verdict==='accepted')validCheckers.add(e.id);
 }
 for(const e of native) {
   const checked=byId.get(e.predecessor);
   if(!validCheckers.has(e.predecessor)||!same(e,checked)||!text(e.data.effectKey)||!syntheticBinding(e)||
      !Array.isArray(e.data.requires)||e.data.requires.length>64||!e.data.requires.every(x=>text(x))||
      new Set(e.data.requires).size!==e.data.requires.length||e.data.requires.includes(e.id)) {
     emitHold(e.id,'missing-exact-supported-attempt-or-effect-contract');continue;
   }
   let current=e,valid=true,visible=true,cause=null;
   // Follow only unambiguous exact predecessor choices. Never pick latest by spelling or ingest order.
   const seen=new Set([e.id]);
   for(let j=0;j<=certain.length;j++) {
    const next=transitions.get(current.id)||[];
    if(next.length===0)break;
    for(const z of next)visitedTransitions.add(z.id);
    if(next.length!==1){
     // It is not enough for the fork heads to be about display: a visible
     // later invalidity on either branch is a dispute about present support.
     const reach=[...next],forkSeen=new Set();
     let onlyDisplay=valid&&visible;
     for(let q=0;q<reach.length;q++){
       const z=reach[q]; if(forkSeen.has(z.id)){onlyDisplay=false;continue;}
       forkSeen.add(z.id); visitedTransitions.add(z.id);
       const describedDisplay=(z.kind==='withdrawal'&&z.data.action==='display-only')||(z.kind==='restoration'&&z.data.action==='reauthorize-display');
       if(!describedDisplay||!same(e,z)||!syntheticBinding(z)||z.data.effectKey!==e.data.effectKey)onlyDisplay=false;
       for(const y of transitions.get(z.id)||[])reach.push(y);
     }
     const reason=onlyDisplay?'competing-display-successor':'competing-lifecycle-successor';
     for(const z of reach)emitHold(z.id,reason);
     if(!onlyDisplay)valid=false;
     visible=false;cause=reason;break;
    }
    const t=next[0];
    if(seen.has(t.id)||!same(e,t)||!syntheticBinding(t)||t.data.effectKey!==e.data.effectKey){emitHold(t.id,'unbound-lifecycle-predecessor');valid=false;visible=false;cause='unbound-lifecycle-predecessor';break}
    seen.add(t.id);
    if(t.kind==='withdrawal'&&t.data.action==='display-only'&&valid&&visible){visible=false;cause='display-withdrawn';}
    else if(t.kind==='correction'&&t.data.action==='exact-invalidity'&&valid){valid=visible=false;cause='exact-invalidity';}
    else if(t.kind==='restoration'&&t.data.action==='reauthorize-display'&&valid&&!visible&&cause==='display-withdrawn') {visible=true;cause=null;}
    else if(t.kind==='readmission'&&t.data.action==='reaffirm-exact-proof'&&!valid&&cause==='exact-invalidity'&&t.data.independentDisposition==='reverified') {
      // Only a new checked attempt for the same exact artifact, scoped by separately attested fictional approval.
      const rr=byId.get(t.data.reverifiedAttempt);
      if(!validCheckers.has(t.data.reverifiedAttempt)||rr.subject!==e.subject||rr.version!==e.version||rr.attempt===e.attempt||
        ts(rr.eventTime.lo,'reverification')<ts(current.eventTime.hi,'invalidation')||
        ts(rr.eventTime.hi,'reverification')>ts(t.eventTime.lo,'readmission')){
        emitHold(t.id,'independent-reverification-unavailable');break;
      }
      valid=true;visible=false;cause='readmitted-held-for-current-serving';
    } else {emitHold(t.id,'unsupported-lifecycle-transition');valid=false;visible=false;cause='unsupported-lifecycle-transition';break;}
    current=t;
   }
   roots.set(e.id,{event:e,valid,visible,cause});
 }
 for(const [prev,ts] of transitions) for(const e of ts)if(!visitedTransitions.has(e.id))emitHold(e.id,'exact-predecessor-unavailable');
 // Route support uses an exact occurrence key; effect equivalence is used
 // only afterwards for grouping, never to substitute a checked dependency.
 const allKeys=new Set(roots.keys()),routes=[];
 for(const [id,r] of roots){
   const req=r.event.data.requires; for(const k of req)allKeys.add(k);
   routes.push({id,effect:id,requires:req,supports:[r.event.evidence[0].digest],roles:[],relation:req.length?'composition':'original'});
 }
 if(allKeys.size>4096){for(const id of roots.keys())emitHold(id,'frozen-dependency-frame-bound-exceeded');return {activeEffects:[],factualDisplay:[],meaningful:false};}
 const active=new Set();
 if(allKeys.size){
   const graph=buildGraph({frame:'closed-fixture-exact-support-keys/v1',effects:[...allKeys].map(id=>({id,meaning:'exact support occurrence: '+id})),routes});
   const result=projectGraph(graph,[...roots].filter(([,r])=>r.valid).map(([id])=>id));
   for(const e of result.effects)active.add(e.id);
 }
 const effectSets=new Map(),display=[];
 for(const id of active) {
   const r=roots.get(id),e=r.event,k=e.data.effectKey;
   if(!effectSets.has(k))effectSets.set(k,[]);effectSets.get(k).push(id);
   if(r.visible)display.push({id,subject:e.subject,version:e.version,effect:k,visible:true});
 }
 for(const [id,r] of roots)if(!active.has(id))emitHold(id,r.cause??'exact-dependency-inactive');
 return {activeEffects:[...effectSets].sort((a,b)=>order(a[0],b[0])).map(([effect,supports])=>({effect,supports:supports.sort(order)})),
  factualDisplay:display.sort((a,b)=>order(a.id,b.id)),meaningful:true};
}
// Only disjoint interval components have an evidentiary ordering. A tied or
// transitively overlapping block is ordered lexically for rendering only.
function orderedTimeline(events,start){
 const inOrder=events.map(e=>({e,...interval(e.eventTime,'event')})).sort((a,b)=>a.lo-b.lo||a.hi-b.hi||order(a.e.id,b.e.id));
 const blocks=[];
 for(const a of inOrder){
  const b=blocks.at(-1);
  if(!b||a.lo>b.hi)blocks.push({lo:a.lo,hi:a.hi,members:[a]});
  else {b.hi=Math.max(b.hi,a.hi);b.members.push(a);}
 }
 return {events:blocks.flatMap((b,i)=>b.members.sort((a,c)=>order(a.e.id,c.e.id)).map(a=>({...a.e,
    scopeRelation:a.hi<start?'pre-window-context':a.lo>=start?'in-window':'window-start-uncertain',displayOrderGroup:i}))),
    chronology:blocks.map((b,i)=>({displayOrderGroup:i,lo:new Date(b.lo).toISOString(),hi:new Date(b.hi).toISOString(),
      kind:b.members.length===1?(b.lo===b.hi?'exact':'interval'):b.lo===b.hi?'same-instant-no-priority-inference':'overlapping-order-unresolved',
      ids:b.members.map(x=>x.e.id)}))};
}
export function project(input,{asOf,mode,observedBy=asOf}={}) {
 const env=envelope(input),seg=env.segment;
 must(['as-known','retrospective'].includes(mode),'choose as-known or retrospective');
 const target=ts(asOf,'as-of'),collection=ts(observedBy,'observed-by'),start=ts(seg.window.start,'start');
 must(target>=start&&target<ts(seg.window.end,'end'),'cut outside the half-open replay window');
 const candidates=[],held=[];
 for(const e of env.events) {
   if(ts(e.observedAt,'observation')>collection)continue;
   if(mode==='as-known') {
     const a=interval(e.availableTime,'availability');
     if(a.hi===null||a.hi>target)continue;
     // An unauthenticated assertion of a public source's past availability cannot promote it.
     // A record observed by the cut can be shown at the cut without asserting earlier availability.
     if(seg.realm==='public-observation'&&ts(e.observedAt,'observation')>target)continue;
   }
   const t=interval(e.eventTime,'event');
   if(t.lo!==null&&t.lo>target)continue;
   if(seg.realm==='public-observation'&&!pubKinds.has(e.kind)){held.push({id:e.id,reason:'public-metadata-ingress-only'});continue}
   if(t.lo===null||t.hi===null||t.hi>target){held.push({id:e.id,reason:'occurrence-time-unresolved'});continue}
   candidates.push(e);
 }
 const byId=new Map(candidates.map(e=>[e.id,e]));
 const certain=candidates.filter(e=>{
   const p=byId.get(e.predecessor);
   if(p?.eventTime.lo&&ts(p.eventTime.lo,'predecessor')>ts(e.eventTime.hi,'event')){held.push({id:e.id,reason:'causal-clock-contradiction'});return false;}
   return true;
 });
 const cleanSegment={id:seg.id,realm:seg.realm,window:seg.window,coverage:seg.coverage,baseline:seg.baseline};
 const coverage={status:seg.realm==='fictional'&&seg.baseline==='verified'&&seg.coverage==='complete'?'FICTIONAL_CLOSED_FIXTURE':'HOLD',
  reason:seg.realm==='public-observation'?'public metadata only; authoritative original submissions, coverage and baseline not established':seg.baseline!=='verified'?'preceding baseline incomplete':seg.coverage!=='complete'?'source population incomplete':'closed fictional coverage only'};
 const {meaningful,...m}=seg.realm==='fictional'&&coverage.status==='FICTIONAL_CLOSED_FIXTURE'?math(certain,held):{activeEffects:[],factualDisplay:[],meaningful:false};
 const out={profile:'lts.historical-replay/1',segment:cleanSegment,cut:{asOf,mode,observedBy},coverage,...orderedTimeline(certain,start),held:held.sort((a,b)=>order(a.id,b.id)),
  ...m,counts:{confirmedEvents:certain.length,preWindowContextEvents:certain.filter(e=>ts(e.eventTime.hi,'event')<start).length,inWindowEvents:certain.filter(e=>ts(e.eventTime.lo,'event')>=start).length,heldEvents:held.length,activeEffects:meaningful?m.activeEffects.length:null,visibleRecords:meaningful?m.factualDisplay.length:null},
  eligibility:null,valuation:null,points:null,earned:null,ownership:null,priority:null,semanticEngine:meaningful?{sha256:semanticSha256,scope:'fictional-conditional-exact-support-closure'}:null,nonposting:true,authoritativeHistorical:false};
 out.cut.sha256=digest(out);return out;
}
export function stage(input) {const env=envelope(input);return {profile:'lts.historical-replay/checkpoint-1',envelope:env,sha256:digest(env)}}
export function verifyCheckpoint(old) {
 must(plain(old)&&old.profile==='lts.historical-replay/checkpoint-1'&&hash(old.sha256),'invalid checkpoint');
 const s=stage(old.envelope);must(s.sha256===old.sha256,'checkpoint digest mismatch');return s;
}
export function append(existing,newInput,expectedHead) {
 const old=verifyCheckpoint(existing),next=envelope(newInput);
 must(canonical(old.envelope.segment)===canonical(next.segment),'segment/coverage/source-pin revision requires explicit separately approved intake');
 const index=new Map(old.envelope.events.map(e=>[e.id,digest(e)]));const fresh=[];
 for(const e of next.events) {
   if(index.has(e.id))must(index.get(e.id)===digest(e),'conflicting immutable event ID: '+e.id);else fresh.push(e);
 }
 if(!fresh.length)return old;
 must(expectedHead===old.sha256,'stale checkpoint predecessor');
 return stage({segment:old.envelope.segment,events:[...old.envelope.events,...fresh]});
}
function from(p){must(statSync(p).size<=inputCap,'bounded replay input exceeded');return JSON.parse(readFileSync(p,'utf8'));}
export { from as readCheckpointFile };
export function lockedWrite(target,update){
 const lock=target+'.lock',temp=target+'.tmp-'+process.pid;
 const lf=openSync(lock,'wx',0o600);let fd;
 try{
   writeFileSync(lf,JSON.stringify({profile:'lts.historical-writer-lock/1',host:hostname(),pid:process.pid})+'\n');fsyncSync(lf);
   const next=update(),data=JSON.stringify(next,null,2)+'\n';
   must(Buffer.byteLength(data)<=inputCap,'bounded replay checkpoint exceeded');
   fd=openSync(temp,'wx',0o600);writeFileSync(fd,data);fsyncSync(fd);closeSync(fd);fd=undefined;
   renameSync(temp,target);let dir=openSync(dirname(resolve(target)),'r');try{fsyncSync(dir)}finally{closeSync(dir)}
   return next.sha256;
 }finally{if(fd!==undefined)closeSync(fd);try{unlinkSync(temp)}catch{}closeSync(lf);unlinkSync(lock);}
}
function main(a) {
 const [cmd,file,arg,mode,end]=a;
 if(cmd==='project'||cmd==='view'){
   const raw=from(file),env=cmd==='view'?verifyCheckpoint(raw).envelope:raw;
   console.log(JSON.stringify(project(env,{asOf:arg,mode,observedBy:end??arg}),null,2));return;
 }
 if(cmd==='stage'){
   if(!arg)die('stage INPUT OUTPUT');
   const next=stage(from(file));console.log(lockedWrite(arg,()=>{try{statSync(arg)}catch(e){if(e.code==='ENOENT')return next;throw e;}die('checkpoint already exists');}));return;
 }
 if(cmd==='append'){
   if(!arg||!hash(mode))die('append CHECKPOINT INPUT EXPECTED_HEAD');
   const incoming=from(arg);console.log(lockedWrite(file,()=>append(from(file),incoming,mode)));return;
 }
 die('usage: project INPUT ASOF MODE [OBSERVED_BY] | stage INPUT OUTPUT | append CHECKPOINT INPUT EXPECTED_HEAD | view CHECKPOINT ASOF MODE [OBSERVED_BY]');
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)try{main(process.argv.slice(2))}catch(e){console.error('HOLD: '+e.message);process.exitCode=2}
