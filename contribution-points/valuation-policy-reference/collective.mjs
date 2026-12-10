// Private synthetic interface reference. No signer, rate book, network, storage or economic output.
import {createHash} from 'node:crypto';
const PROFILE='lts.integrated-candidate/8';
const MD='lts.valuation-reference/1';
const limits=Object.freeze({syntheticOnly:true,nonposting:true,posting:false,historical:false,points:null,
 officialEligibility:null,entitlement:null,ownership:null,allocation:null,movements:null});
const families=new Set(['mathematical-progress','transfer-reuse','negative-correction','assurance','efficiency','programme-service']);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const key=x=>typeof x==='string'&&/^[a-zA-Z0-9_.:/-]{1,160}$/.test(x);
const own=(x,k)=>Object.hasOwn(x,k);
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const fields=(x,ks)=>plain(x)&&Object.keys(x).length===ks.length&&ks.every(k=>own(x,k));
const ok=(x,reason)=>{if(!x)throw Error(reason)};
const arr=(x,n)=>Array.isArray(x)&&x.length<=n;
const whole=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,35})$/.test(x);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const C=x=>{
  let nodes=0;
  const care=(a,d)=>{
    ok(++nodes<=250000&&d<=44,'bounded-commitment');
    if(a===null||typeof a==='boolean'||typeof a==='string'&&a.length<=1048576||Number.isSafeInteger(a)&&!Object.is(a,-0))return JSON.stringify(a);
    if(Array.isArray(a)){ok(Object.keys(a).length===a.length&&Object.keys(a).every((k,i)=>k===String(i)),'noncanonical-array');return '['+a.map(y=>care(y,d+1)).join(',')+']';}
    ok(plain(a)&&!Object.getOwnPropertySymbols(a).length,'noncanonical-value');
    const ds=Object.getOwnPropertyDescriptors(a);
    return '{'+Object.keys(a).sort().map(k=>{ok(own(ds[k],'value'),'noncanonical-property');return JSON.stringify(k)+':'+care(ds[k].value,d+1);}).join(',')+'}';
  };
  return care(x,0);
};
const H=(name,x)=>createHash('sha256').update(MD+'\0'+name+'\0'+C(x)).digest('hex');
export const projectionCommitment=projection=>H('frozen-projection-input',projection);
export const transitionCommitment=contract=>H('exact-transition-contract',contract);
export const hypothesisCommitment=p=>H('hypothesis',p);
export const emptyScopeCommitment=k=>H('independent-empty-predecessor-scope',{scope:k.scope,beforeDigest:k.beforeDigest,coverageRef:k.coverageRef,subjectRef:k.subjectRef});
export const correctionCommitment=p=>H('correction-plan',p);
export function measuredStateQuery(k,side){
 ok(['before','after'].includes(side),'invalid-state-side');
 return {scope:k.scope,subjectRef:k.subjectRef,policy:k[side+'Policy'],projectionDigest:k[side+'Digest'],
 axesCommitment:H('canonical-typed-axes',[...k.axes].sort((a,b)=>cmp(a.id,b.id)))};
}
export function measuredStateCommitment(k,side){
 const m=k[side+'Atoms'].map(e=>[e.row,e.evidenceDigest,e.axis,e.atom,e.quantity]).sort((a,b)=>cmp(C(a),C(b)));
 return H('immutable-projected-measurement',{query:measuredStateQuery(k,side),measurements:m});
}
export const hypothesisRuleCommitment=(h,a)=>H('whole-policy-axis-hypothetical-rule',{
 mode:h.mode,policy:h.policy,axis:h.axis,shape:{family:a.family,frame:a.frame,unit:a.unit,aggregation:a.aggregation,better:a.better},
 linear:h.linear,quadratic:h.quadratic,denominator:h.denominator,anchorRef:h.anchorRef,domainLo:h.domainLo,domainHi:h.domainHi
});
const stop=(reason,facts=null)=>({profile:MD,status:'hold',reason,facts,...limits});
const freeze=x=>{
 if(x!==null&&typeof x==='object'&&!Object.isFrozen(x)){for(const z of Object.values(x))freeze(z);Object.freeze(x);}
 return x;
};
const actualRef=a=>Object.freeze({id:a.id,scope:a.scope,status:a.status,evidenceDigest:a.evidenceDigest,kind:a.kind});
function safeFacts(d,scope){
 if(!plain(d)||d.profile!==PROFILE||d.status!=='evaluated-synthetic'||d.nonposting!==true||d.posting!==false||
    d.syntheticOnly!==true||d.historical!==false||!['officialEligibility','valuation','allocation','ownership','points','entitlement'].every(k=>d[k]===null)||
    !hex(d.inputDigest)||!hex(d.candidateDigest)||!arr(d.records,512))return null;
 const seen=new Set(),rows=[];
 for(const a of d.records){
   if(!fields(a,['id','scope','status','evidenceDigest','kind'])||!hex(a.id)||!key(a.scope)||!key(a.kind)||!hex(a.evidenceDigest)||
    !['candidate','hold','withdrawn'].includes(a.status)||seen.has(a.id))return null;
   seen.add(a.id);if(a.scope===scope)rows.push(actualRef(a));
 }
 return {inputDigest:d.inputDigest,candidateDigest:d.candidateDigest,rows:rows.sort((a,b)=>cmp(a.id,b.id))};
}
function axesFor(a){
 ok(arr(a,16)&&a.length>0,'missing-or-unbounded-comparison-axes');const m=new Map();
 for(const x of a){
  ok(fields(x,['id','family','frame','unit','aggregation','better'])&&key(x.id)&&families.has(x.family)&&hex(x.frame)&&key(x.unit)&&
   ['disjoint-sum','single-measure'].includes(x.aggregation)&&['increase','decrease'].includes(x.better)&&!m.has(x.id),'invalid-typed-axis');
  m.set(x.id,x);
 }
 return m;
}
function state(rs,rows,axes){
 ok(arr(rs,2048),'missing-or-unbounded-effect-map');
 const actual=new Map(rows.map(r=>[r.id,r])), reached=new Set(), input=new Set(), atoms=new Map(), buckets=new Map([...axes.keys()].map(k=>[k,new Map()]));
 for(const e of rs){
  ok(fields(e,['row','evidenceDigest','axis','atom','quantity','relationRef'])&&hex(e.row)&&hex(e.evidenceDigest)&&key(e.axis)&&hex(e.atom)&&whole(e.quantity)&&hex(e.relationRef),'invalid-effect-map-entry');
  const r=actual.get(e.row);ok(r?.status==='candidate'&&r.kind!=='named-finite-comparator-preview'&&r.kind!=='scoped-comparator-disposition'&&r.evidenceDigest===e.evidenceDigest,'untethered-withdrawn-held-or-preview-effect');
  ok(axes.has(e.axis),'unmatched-axis');
  const slot=e.row+':'+e.atom;ok(!input.has(slot),'repeated-map-slot');input.add(slot);reached.add(e.row);
  const a=atoms.get(e.atom);
  ok(!a||(a.axis===e.axis&&a.quantity===e.quantity),'alias-or-cross-axis-atom-conflict');
  atoms.set(e.atom,e);buckets.get(e.axis).set(e.atom,e.quantity);
 }
 ok(rows.every(x=>x.status!=='candidate'||reached.has(x.id)),'candidate-effect-omitted');
 const totals=new Map();
 for(const [id,by] of buckets){
  ok(axes.get(id).aggregation==='disjoint-sum'||by.size===1,'unpaired-or-bundled-single-measure');
  totals.set(id,[...by.values()].reduce((s,n)=>s+BigInt(n),0n));
 }
 return {totals,atoms};
}
function readyScope(d,scope){
 if(d.aggregate?.status==='hold')return false;
 if(scope.startsWith('group:')){
  const group=scope.slice(6);
  return d.aggregate?.status==='evaluated'&&d.aggregate.groups?.some(g=>g.group===group&&g.status==='evaluated')&&
    d.routeContinuity?.some(x=>x.group===group&&x.status==='ready');
 }
 return Array.isArray(d.local)&&d.local.filter(l=>l.scope===scope).length===1&&
   d.local.some(l=>l.scope===scope&&l.status==='evaluated')&&!d.aggregate?.covered?.includes(scope);
}
function clockAllows(w){
 if(!fields(w,['clock','receiptLo','receiptHi','policyFrom','policyUntil'])||!key(w.clock)||
   ![w.receiptLo,w.receiptHi,w.policyFrom,w.policyUntil].every(whole))return false;
 const [lo,hi,start,end]=[w.receiptLo,w.receiptHi,w.policyFrom,w.policyUntil].map(BigInt);
 return start<=lo&&lo<=hi&&hi<end;
}
function bindPin(pin,subject){try{return typeof pin==='function'&&pin(subject)===subject;}catch{return false;}}
export function evaluateTransition(input, trust={}){
 let facts=null;
 try{
  ok(fields(input,['before','after','contract']),'invalid-transition-envelope');
  const {before,after,contract:k}=structuredClone(input);
  ok(fields(k,['scope','beforeDigest','afterDigest','beforePolicy','afterPolicy','subjectRef','windowRef','window','triggerRef','comparisonRef','dependencyRef','coverageRef','partitionRef','roleEvidenceRef','axes','beforeAtoms','afterAtoms'])&&
   key(k.scope)&&[k.beforeDigest,k.afterDigest,k.beforePolicy,k.afterPolicy,k.subjectRef,k.windowRef,k.triggerRef,k.comparisonRef,k.dependencyRef,k.coverageRef,k.partitionRef,k.roleEvidenceRef].every(hex),'missing-exact-contract-prerequisite');
  ok(projectionCommitment(before)===k.beforeDigest&&projectionCommitment(after)===k.afterDigest,'frozen-projection-mismatch');
  ok(bindPin(trust.pinTransition,transitionCommitment(k)),'no-independent-exact-transition-pin');
  const a=safeFacts(before,k.scope),b=safeFacts(after,k.scope);
  ok(a&&b&&b.rows.length>0,'unverified-recognition-output-or-empty-successor');
  facts={scope:k.scope,before:a,after:b,roleEvidenceRef:k.roleEvidenceRef};
  ok(k.beforePolicy===k.afterPolicy,'different-policy-cuts-no-direct-delta');
  ok(clockAllows(k.window),'unverified-or-cross-version-trigger-window');
  ok(![...a.rows,...b.rows].some(r=>r.status==='hold'),'unresolved-selected-scope');
  ok(readyScope(before,k.scope)&&readyScope(after,k.scope),'unresolved-or-absent-recognition-scope');
  if(!a.rows.length)ok(bindPin(trust.pinEmptyScope,emptyScopeCommitment(k)),'empty-predecessor-not-independently-established');
  const latest=new Map(b.rows.map(r=>[r.id,r]));
  ok(a.rows.every(r=>latest.has(r.id)),'prior-row-needs-explicit-disposition');
  const axes=axesFor(k.axes);
  const p=state(k.beforeAtoms,a.rows,axes),q=state(k.afterAtoms,b.rows,axes);
  const beforeState=measuredStateCommitment(k,'before'),afterState=measuredStateCommitment(k,'after');
  ok(trust.resolveMeasuredState?.(freeze(measuredStateQuery(k,'before')))===beforeState&&
     trust.resolveMeasuredState?.(freeze(measuredStateQuery(k,'after')))===afterState,'no-immutable-measured-scope-state');
  for(const [id,old] of p.atoms){const n=q.atoms.get(id);ok(!n||(n.axis===old.axis&&n.quantity===old.quantity),'semantic-atom-redefined-between-cuts');}
  const deltas=[...axes].sort((a,b)=>cmp(a[0],b[0])).map(([id,x])=>{
    const f=p.totals.get(id),t=q.totals.get(id),d=(t-f)*(x.better==='increase'?1n:-1n);
    return {...x,before:String(f),after:String(t),orientedDelta:String(d),
      added:[...q.atoms].filter(([id,a])=>a.axis===x.id&&!p.atoms.has(id)).map(([id])=>id).sort(),
      removed:[...p.atoms].filter(([id,a])=>a.axis===x.id&&!q.atoms.has(id)).map(([id])=>id).sort()};
  });
  const sign=d=>BigInt(d.orientedDelta)>0n?1:BigInt(d.orientedDelta)<0n?-1:0;
  const plus=deltas.some(d=>sign(d)>0),minus=deltas.some(d=>sign(d)<0);
  const comparison=plus&&minus?'tradeoff':plus?'improvement':minus?'regression':'no-measured-change';
  const transition=transitionCommitment(k);
  return freeze({profile:MD,status:'rate-free-comparison',transition,policy:k.beforePolicy,beforeState,afterState,comparison,facts,deltas,...limits});
 }catch(e){return stop(e.message,facts);}
}
// On purpose, independently recompute the transition; an arbitrary caller-supplied result is not a budget.
export function evaluateHypothesis(input,hypothesis,trust={}){
 try{
  const c=evaluateTransition(input,trust);
  ok(c.status==='rate-free-comparison'&&c.deltas.length===1&&['improvement','no-measured-change'].includes(c.comparison),'not-one-supported-nonnegative-comparison');
  const a=c.deltas[0],h=structuredClone(hypothesis);
  ok(fields(h,['mode','transition','policy','axis','linear','quadratic','denominator','anchorRef','domainLo','domainHi'])&&h.mode==='fictional-exact-unitless-potential'&&h.transition===c.transition&&h.policy===c.policy&&h.axis===a.id&&hex(h.anchorRef)&&
     [h.linear,h.quadratic,h.denominator,h.domainLo,h.domainHi].every(whole)&&BigInt(h.denominator)>0n&&(BigInt(h.linear)>0n||BigInt(h.quadratic)>0n)&&
     a.better==='increase','invalid-incomparable-or-nonhypothetical-rule');
  ok(a.aggregation!=='disjoint-sum'||a.removed.length===0,'removed-effects-need-separate-reconciliation');
  ok(BigInt(h.domainLo)<=BigInt(a.before)&&BigInt(a.after)<=BigInt(h.domainHi),'outside-supported-anchor-envelope');
  const rule=hypothesisRuleCommitment(h,a);
  const lookup=Object.freeze({policy:h.policy,axis:h.axis,family:a.family,frame:a.frame,unit:a.unit,aggregation:a.aggregation,better:a.better});
  ok(trust.resolveHypothesisRule?.(lookup)===rule,'no-immutable-policy-wide-hypothetical-rule');
  const hd=hypothesisCommitment(h);
  ok(bindPin(trust.pinHypothesis,hd),'no-separate-hypothetical-rule-pin');
  const F=x=>BigInt(h.linear)*x+BigInt(h.quadratic)*x*x;
  return {profile:MD,status:'hypothetical-exact-variation',transition:c.transition,hypothesis:hd,rule,beforeState:c.beforeState,afterState:c.afterState,unit:'fictional-index',difference:{numerator:String(F(BigInt(a.after))-F(BigInt(a.before))),denominator:h.denominator},...limits};
 }catch(e){return stop(e.message);}
}
// Signals which independent evidence must be handed to an authorized accounting review later.
// The proof capsule below is a fictional reference only. No amount, payee, balance or write API.
export function prepareCorrection(input, trust={}){
 try{
  const p=structuredClone(input);
  ok(fields(p,['mode','kind','scope','expectedAccountingPredecessor','originalBookedAwardRef','originalPolicy','applicableHistoricalPolicy','correctedEntitlementRef','dependencyClosureRef','protectionRef','protection','evidenceCutRef'])&&p.mode==='fictional-nonposting-correction'&&key(p.scope)&&
    ['ownership-only','entitlement-replacement'].includes(p.kind)&&['protected','clear','unresolved'].includes(p.protection)&&
    [p.expectedAccountingPredecessor,p.originalBookedAwardRef,p.originalPolicy,p.applicableHistoricalPolicy,p.correctedEntitlementRef,p.dependencyClosureRef,p.protectionRef,p.evidenceCutRef].every(hex),'missing-correction-lineage');
  ok(bindPin(trust.pinCorrection,correctionCommitment(p)),'no-independent-correction-mandate');
  ok(p.protection==='clear','protected-or-unresolved-prior-obligation');
  ok(p.kind!=='ownership-only'||p.originalPolicy===p.applicableHistoricalPolicy,'ownership-only-cannot-change-policy');
  return {profile:MD,status:'private-correction-reconciliation-required',plan:correctionCommitment(p),
    instructions:p.kind==='ownership-only'?['preserve-actual-booked-total','verify-ownership-separately']:
       ['reference-actual-original-booked-award','reconstruct-under-independently-applicable-historical-policy','explicitly-reconcile-difference-without-posting'],
    expectedAccountingPredecessor:p.expectedAccountingPredecessor,originalBookedAwardRef:p.originalBookedAwardRef,...limits};
 }catch(e){return stop(e.message);}
}
