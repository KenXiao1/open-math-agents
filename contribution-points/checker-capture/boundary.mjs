import {createHash} from 'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
export const digest=b=>{if(!Buffer.isBuffer(b)||b.length>4_000_000)throw Error('missing or oversized bytes');return hash(b)};
const enc=x=>Buffer.from(JSON.stringify(x));
const d=(domain,x)=>hash(enc([domain,x]));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9._:/-]{1,140}$/.test(x);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const check=(x,s)=>{if(!x)throw Error(s)};
const realm='closed-fictional-research-v1';
const immutable=x=>Object.freeze(x);
const holds={nonposting:true,officialEligibility:null,entitlement:null,rates:null,points:null};
const hold=(reason)=>immutable({status:'HOLD',reason,...holds});
export function moduleSnapshot(modules){
 check(Array.isArray(modules)&&modules.length&&modules.length<=90,'module inventory');
 const prior=new Set(), ordered=[];
 for(const m of modules){
  check(id(m.name)&&id(m.locator)&&!prior.has(m.name),'unbound module resolution');
  check(Array.isArray(m.parents)&&new Set(m.parents).size===m.parents.length&&m.parents.every(x=>prior.has(x)),'incomplete dependency order');
  ordered.push(immutable([m.name,m.locator,digest(m.bytes),immutable([...m.parents])]));prior.add(m.name);
 }
 return immutable({count:ordered.length,list:immutable(ordered),root:d('lts-fixture-module-dag/v1',ordered)});
}
export function createFixtureBoundary({epoch,expected,enabled=false}){
 // Installation is a commissioning boundary for this owned process only, not a byte-import or signing API.
 check(Number.isSafeInteger(epoch)&&epoch>0&&Array.isArray(expected),'fixture installation');
 const by=new Map(expected.map(x=>[x.attempt,structuredClone(x)]));
 check(by.size===expected.length,'duplicate installation attempt');
 const candidates=new WeakMap(), terminals=new WeakMap(), history=new Map(), conflicts=new Set();
 const active=new Map(), reserved=new Set(), retired=new Set();let cut=epoch;
 const version='trusted-native-fx/v1';
 const metrics={observed:0,optionalDispatches:0};
 function observe({attempt,parent,member,submitted,actualInput,loadedModules,configuration,observation,
    declaration,proposition,kind,completeness,sourceScope}){
  if(!enabled)return null;
  try {
   metrics.observed++;
   check(id(attempt)&&id(parent)&&id(member)&&id(declaration)&&typeof proposition==='string'&&proposition.split(' ').length<=4&&proposition.split(' ').every(id),'unbound fixture identity');
   const p=by.get(attempt);
   check(p&&p.realm===realm&&p.epoch===cut&&p.parent===parent&&p.member===member&&p.declaration===declaration&&p.proposition===proposition&&p.kind===kind,'unexpected attempt/member/target');
   check(completeness==='bounded-complete'&&Buffer.isBuffer(observation)&&observation.length>0&&observation.length<=131072,'optional incomplete or oversized observation');
   check(['retained-native-fixed-inventory','emulated-loaded-inventory'].includes(sourceScope)&&sourceScope===p.sourceScope,'no authorized source scope');
   const modules=moduleSnapshot(loadedModules);
   const fields=['checker','guard','toolchain','compilerOptions','catalogue','axiomPolicy','placeholderPolicy'];
   const cfg=fields.map(k=>[k,digest(configuration[k])]);
   const context=[digest(submitted),digest(actualInput),modules.root,cfg,declaration,proposition,kind];
   check(d('lts-fixture-exact-context/v1',context)===p.expectedContext&&digest(observation)===p.expectedObservation,'actual bytes differ from commissioned fixture');
   const bound=immutable({version,realm,parent,member,attempt,epoch:cut,declaration,proposition,kind,sourceScope,
     submitted:context[0],actualInput:context[1],modules:modules.root,configuration:d('lts-fixture-configuration/v1',cfg),
     mathematicalObject:d('lts-fixture-object/v1',[modules.root,cfg,declaration,proposition,kind,digest(observation)]),
     capture:completeness,observation:digest(observation)});
   const cap=immutable({});
   candidates.set(cap,bound);return cap;
  }catch(e){return hold(e.message)}
 }
 function terminal({attempt,parent,member,realm:rr,epoch:ee,guard,axioms,verdict,mode,checked}){
  const p=by.get(attempt);
  check(p&&rr===realm&&ee===cut&&parent===p.parent&&member===p.member&&mode===p.kind&&hex(checked),'uncommissioned terminal context');
  check(['ok','failed','not-applicable'].includes(guard)&&['ok','failed','not-applicable'].includes(axioms)&&['accepted','rejected','statement-elaborates-only','timeout','fault'].includes(verdict),'terminal disposition');
  const bound=immutable({attempt,parent,member,epoch:ee,guard,axioms,verdict,mode,checked});
  const identity=d('lts-fixed-terminal/v1',bound);
  // Only an exact, out-of-band commissioned terminal can enter custody. Plain contradictions
  // are not authorized, and cannot suppress a previously verified record by themselves.
  if(!Array.isArray(p.expectedTerminals)||!p.expectedTerminals.includes(identity))return null;
  if(history.has(attempt)&&history.get(attempt)!==identity)conflicts.add(attempt);
  else history.set(attempt,identity);
  const t=immutable({});terminals.set(t,bound);return t;
 }
 async function release(t,c,dispatch){
  const term=terminals.get(t);
  if(!term)return hold('terminal not authorized');
  const baseVerdict=term.verdict;
  const result=(status,reason,extra={})=>immutable({status,baseVerdict,reason,...holds,...extra});
  if(!enabled)return result('DISABLED','optional path disabled');
  if(cut!==term.epoch||conflicts.has(term.attempt))return result('HOLD','stale or conflicting terminal');
  if(!['accepted','rejected'].includes(term.verdict)||term.guard!=='ok'||term.axioms!=='ok')
    return result('HOLD','terminal does not authorize proof');
  const obs=candidates.get(c);
  if(!obs||obs.attempt!==term.attempt||obs.parent!==term.parent||obs.member!==term.member||
     obs.epoch!==term.epoch||obs.actualInput!==term.checked||obs.kind!==term.mode)return result('HOLD','unbound optional observation');
  if(!['proof','disproof','reduction','value'].includes(obs.kind))return result('HOLD','nonproof mode');
  if(obs.declaration!==by.get(obs.attempt).guardedRoot)return result('HOLD','companion is not the guarded solution');
  if(retired.has(term.attempt))return result('HOLD','scoped withdrawal retained');
  if(term.verdict==='rejected')return result('HOLD','exact fictional rejected terminal',{
    rejection:immutable({terminal:d('lts-fixed-terminal/v1',term),submitted:obs.submitted})
  });
  if(active.has(term.attempt))return result('EXACT-REPLAY','no second release');
  if(reserved.has(term.attempt))return result('HOLD','attempt already in flight');
  const receipt=d('lts-fictional-receipt/v1',[obs,term]);
  metrics.optionalDispatches++; reserved.add(term.attempt);
  try {
   if(await dispatch(receipt)!==true)return result('HOLD','optional persistence not committed');
  }catch { return result('HOLD','optional worker or persistence unavailable'); }
  finally {reserved.delete(term.attempt);}
  if(cut!==term.epoch||conflicts.has(term.attempt)||retired.has(term.attempt))return result('HOLD','optional result became stale or contradictory');
  const issued=result('LOCAL-RESEARCH','fixed-fictional-only',{receipt,observation:obs,loadedAuthority:false,portableAuthority:false});
  active.set(term.attempt,issued);return issued;
 }
 return immutable({observe,terminal,release,advance:(n)=>{check(Number.isSafeInteger(n)&&n>cut,'epoch predecessor');cut=n},
  rely(attempt){const x=active.get(attempt);return x?.observation.epoch===cut&&!conflicts.has(attempt)&&!retired.has(attempt)?x:null},
  withdraw(attempt){check(by.has(attempt),'uncommissioned withdrawal scope');retired.add(attempt)},
  metrics:()=>({...metrics})});
}
export function expectedContext({submitted,actualInput,loadedModules,configuration,declaration,proposition,kind}){
 const fields=['checker','guard','toolchain','compilerOptions','catalogue','axiomPolicy','placeholderPolicy'];
 return d('lts-fixture-exact-context/v1',[digest(submitted),digest(actualInput),moduleSnapshot(loadedModules).root,
    fields.map(k=>[k,digest(configuration[k])]),declaration,proposition,kind]);
}
export function sealTerminal({attempt,parent,member,epoch,guard,axioms,verdict,mode,checked}){
 return d('lts-fixed-terminal/v1',{attempt,parent,member,epoch,guard,axioms,verdict,mode,checked});
}
export {realm};
