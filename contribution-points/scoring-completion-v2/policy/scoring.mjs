import {createHash} from 'node:crypto';
import {evaluateTransition,evaluateHypothesis,hypothesisCommitment,hypothesisRuleCommitment,prepareCorrection,correctionCommitment} from './collective.mjs';

export const SCHEMA='lts.fictional-numerical-rule/2';
const REALM='fictional-only';
const BASE=Object.freeze({realm:REALM,posting:false,points:null,ownership:null,allocation:null,entitlement:null});
const verifiedScores=new WeakSet();
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const fields=(o,ks)=>plain(o)&&Object.keys(o).length===ks.length&&ks.every(k=>own(o,k));
const ok=(x,r)=>{if(!x)throw Error(r);};
const whole=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,35})$/.test(s);
const int=s=>typeof s==='string'&&/^(0|-?[1-9][0-9]{0,259})$/.test(s);
const key=s=>typeof s==='string'&&/^[a-zA-Z0-9_.:/-]{1,160}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const frozen=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(frozen);Object.freeze(x);}return x;};
const canon=x=>{
 if(x===null||typeof x==='string'||typeof x==='boolean')return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(canon).join(',')+']';
 ok(plain(x),'noncanonical-policy-object');
 return '{'+Object.keys(x).sort(cmp).map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}';
};
export const digest=(domain,payload)=>createHash('sha256').update('lts.scoring-completion/2\0'+domain+'\0'+canon(payload)).digest('hex');
const match=(fn,k,v)=>typeof fn==='function'&&fn(frozen(k))===v;
const hold=(reason,verified=null)=>frozen({...BASE,status:'HOLD',reason,verified,exact:null,quantized:null});
const gcd=(a,b)=>{if(a<0n)a=-a;while(b!==0n){const t=a%b;a=b;b=t;}return a;};
const rational=(n,d)=>{
 ok(d>0n,'invalid-positive-denominator');const g=gcd(n,d);return {n:String(n/g),d:String(d/g)};
};
const rat=r=>{ok(fields(r,['n','d'])&&int(r.n)&&int(r.d)&&BigInt(r.d)>0n,'invalid-rational');return [BigInt(r.n),BigInt(r.d)];};
const add=(a,b)=>{const [n,d]=rat(a),[m,e]=rat(b);return rational(n*e+m*d,d*e);};
const sub=(a,b)=>{const [n,d]=rat(a),[m,e]=rat(b);return rational(n*e-m*d,d*e);};
export function roundMinor(amount,scale){
 ok(whole(scale)&&/^10{0,6}$/.test(scale),'invalid-power-of-ten-scale');
 const [n,d]=rat(amount),p=n*BigInt(scale),u=p<0n?-p:p;
 let q=u/d; const r=u%d;
 if(r*2n>d||(r*2n===d&&(q&1n)===1n))q++;
 return String(p<0n?-q:q);
}
const F=(c,x)=>rational(BigInt(c.linear)*x+BigInt(c.quadratic)*x*x,BigInt(c.denominator));
const axisKeys=['id','family','frame','unit','aggregation','better'];
const shape=a=>Object.fromEntries(axisKeys.map(k=>[k,a[k]]));
const policyKeys=['schema','realm','version','scope','contractPolicy','axis','origin','base','exception','scale'];
const segmentKeys=['lo','hi','linear','quadratic','denominator','anchorRef'];
const segment=x=>fields(x,segmentKeys)&&['lo','hi','linear','quadratic','denominator'].every(k=>whole(x[k]))&&
 hex(x.anchorRef)&&BigInt(x.lo)<BigInt(x.hi)&&BigInt(x.denominator)>0n&&(BigInt(x.linear)>0n||BigInt(x.quadratic)>0n);
const sameAxis=(a,b)=>fields(a,axisKeys)&&axisKeys.every(k=>a[k]===b[k]);
export function ruleCommitment(policy){return digest('immutable-scope-wide-normalized-rule',policy);}
export function frozenHypothesis(transition,policy){
 return {mode:'fictional-exact-unitless-potential',transition,policy:policy.contractPolicy,axis:policy.axis.id,
  linear:policy.base.linear,quadratic:policy.base.quadratic,denominator:policy.base.denominator,anchorRef:policy.base.anchorRef,
  domainLo:policy.base.lo,domainHi:policy.base.hi};
}
export function frozenRuleLookup(axis,policy){
 return {policy,axis:axis.id,family:axis.family,frame:axis.frame,unit:axis.unit,aggregation:axis.aggregation,better:axis.better};
}

export function quoteCommitment(policy,evidence,rule){
 return digest('independent-fictional-numerical-comparison-approval',{schema:SCHEMA,scope:policy.scope,contractPolicy:policy.contractPolicy,axis:policy.axis,rule,transition:evidence.transition,beforeState:evidence.beforeState,afterState:evidence.afterState,effectSetDigest:evidence.effectSetDigest});
}
function orientation(axis,p,q){
 const direction=axis.better==='increase'?1n:-1n;
 return direction*(BigInt(q)-BigInt(p));
}
function potential(rule,x){
 const b=rule.base,lo=BigInt(b.lo),hi=BigInt(b.hi);
 ok(x>=lo,'below-supported-anchor-range');
 const base=F(b,(x<hi?x:hi)-lo);
 if(x<=hi)return base;
 const e=rule.exception;
 ok(e&&x<=BigInt(e.hi),'outside-supported-anchor-envelope');
 return add(base,F(e,x-hi));
}
export function scoreFictional(input,trust={}){
 let verified=null;
 try{
  ok(fields(input,['comparison','policy']),'unexpected-score-request');
  const {comparison,policy}=structuredClone(input);
  const c=evaluateTransition(comparison,{pinTransition:trust.pinTransition,resolveMeasuredState:trust.resolveMeasuredState,pinEmptyScope:trust.pinEmptyScope});
  ok(c.status==='rate-free-comparison',c.reason??'unverified-comparison');
  const contract=comparison.contract;
  verified={scope:c.facts.scope,contractPolicy:c.policy,transition:c.transition,beforeState:c.beforeState,afterState:c.afterState,comparison:c.comparison,
   deltas:c.deltas,subjectRef:contract.subjectRef,comparisonRef:contract.comparisonRef,partition:contract.partitionRef,roles:contract.roleEvidenceRef,sourceCoverage:contract.coverageRef};
  ok(c.deltas.length===1,'multiple-axes-need-independently-approved-partition-and-exchange-rule');
  const a=c.deltas[0];
  ok(c.comparison==='improvement'||c.comparison==='no-measured-change','regression-or-tradeoff-needs-separate-disposition');
  ok(a.aggregation!=='disjoint-sum'||a.removed.length===0,'removed-effects-need-separate-reconciliation');
  ok(c.comparison!=='no-measured-change'||(a.removed.length===0&&a.added.length===0),'exchanged-effect-identities-need-separate-reconciliation');
  // Identity is the exact semantic atom, not the filing/category/handle; use sets once.
  const beforeAtoms=[...new Set(contract.beforeAtoms.map(x=>x.atom))].sort(cmp);
  const afterAtoms=[...new Set(contract.afterAtoms.map(x=>x.atom))].sort(cmp);
  const effectSetDigest=digest('fictional-semantic-residual',{scope:verified.scope,axis:shape(a),added:a.added,removed:a.removed});
  Object.assign(verified,{beforeAtoms,afterAtoms,effectSetDigest});
  if(policy===null)return hold('no-compatible-fictional-numerical-rule',verified);
  ok(fields(policy,policyKeys)&&policy.schema===SCHEMA&&policy.realm===REALM&&key(policy.version)&&
     policy.scope===verified.scope&&policy.contractPolicy===c.policy&&sameAxis(policy.axis,a)&&whole(policy.origin)&&
     segment(policy.base)&&(policy.exception===null||segment(policy.exception))&&/^10{0,6}$/.test(policy.scale)&&
     typeof policy.scale==='string','policy-not-bound-to-comparison-axis-and-cut');
  ok(!policy.exception||policy.base.hi===policy.exception.lo,'exception-needs-contiguous-base-anchor');
  ok(a.better==='decrease'||policy.origin==='0','increasing-frame-must-start-at-origin');
  const rule=ruleCommitment(policy);
  const binding={realm:REALM,scope:policy.scope,contractPolicy:c.policy,axis:shape(a)};
  ok(match(trust.resolveRule,binding,rule),'no-independent-immutable-scoped-rule');
  const quote=quoteCommitment(policy,verified,rule);
  ok(match(trust.pinQuote,quote,quote),'no-independent-fictional-comparison-approval');
  const x=orientation(a,policy.origin,a.before),y=orientation(a,policy.origin,a.after);
  ok(y>=x,'inconsistent-oriented-measure');
  if(y>BigInt(policy.base.hi)){
    ok(policy.exception!==null&&y<=BigInt(policy.exception.hi),'outside-supported-anchor-envelope');
    const exceptional=digest('fictional-exceptional-measurement-approval',{quote,rule,anchorRef:policy.exception.anchorRef});
    ok(match(trust.pinExceptional,exceptional,exceptional),'exception-not-independently-approved-for-this-comparison');
  }
  const exact={before:potential(policy,x),after:potential(policy,y)};
  exact.delta=sub(exact.after,exact.before);
  const quantized={scale:policy.scale,before:roundMinor(exact.before,policy.scale),after:roundMinor(exact.after,policy.scale)};
  quantized.delta=String(BigInt(quantized.after)-BigInt(quantized.before));
  let frozenCheck=null;
  // Delegate matching canonical increasing polynomial comparisons to the frozen numerical entry point too.
  if(a.better==='increase'&&policy.base.lo==='0'&&y<=BigInt(policy.base.hi)){
   const h=frozenHypothesis(c.transition,policy);
   const fh=hypothesisCommitment(h),fr=hypothesisRuleCommitment(h,a);
   const v=evaluateHypothesis(comparison,h,{pinTransition:trust.pinTransition,resolveMeasuredState:trust.resolveMeasuredState,
    pinEmptyScope:trust.pinEmptyScope,pinHypothesis:q=>q===fh?fh:null,
    resolveHypothesisRule:q=>canon(q)===canon(frozenRuleLookup(a,c.policy))?fr:null});
   ok(v.status==='hypothetical-exact-variation'&&v.rule===fr&&v.beforeState===c.beforeState&&v.afterState===c.afterState&&
      canon(rational(BigInt(v.difference.numerator),BigInt(v.difference.denominator)))===canon(exact.delta),'frozen-arithmetic-disagrees');
   frozenCheck={rule:fr,hypothesis:fh};
  }
  const result=frozen({...BASE,status:'HYPOTHETICAL',unit:'fictional-index',policyVersion:policy.version,rule,quote,verified,exact,quantized,frozenCheck});
  verifiedScores.add(result);
  return result;
 }catch(e){return hold(e.message,verified);}
}
// Research challenger only; neither its bands nor unit counts select the actual scoring rule.
export function filingBandChallenge(filings){
 ok(Array.isArray(filings)&&filings.length<=34&&filings.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=34)&&
    filings.reduce((a,b)=>a+b,0)<=34,'invalid-bounded-band-illustration');
 return {minor:String(filings.reduce((a,n)=>a+(n>=34?2000:n>=17?1000:n>=5?300:50),0)),unit:'fictional-band-label-illustration'};
}

export function bookedRecordCommitment(booked){return digest('immutable-actually-booked-fictional-record',booked);}
const replacementSummary=r=>({scope:r.verified.scope,subjectRef:r.verified.subjectRef,comparisonRef:r.verified.comparisonRef,policy:r.verified.contractPolicy,rule:r.rule,quote:r.quote,
 transition:r.verified.transition,beforeState:r.verified.beforeState,afterState:r.verified.afterState,
 effectSetDigest:r.verified.effectSetDigest,exact:r.exact,quantized:r.quantized});
export function correctedEntitlementCommitment(scored){
 ok(verifiedScores.has(scored),'replacement-must-be-computed-in-this-process');
 return digest('independently-reconstructed-fictional-entitlement-replacement',replacementSummary(scored));
}
// The correction authority and the effect/role relation verifier resolve separate facts.
// An approved numerical replacement, an approved mandate, or common scope do not establish this relation.
export function correctionRelationBinding({mandate,actuallyBooked,currentPredecessor,replacement}){
 if(replacement!==null)ok(verifiedScores.has(replacement),'replacement-must-be-computed-in-this-process');
 return {realm:REALM,kind:mandate.kind,scope:mandate.scope,expectedAccountingPredecessor:currentPredecessor,
  mandate:correctionCommitment(mandate),dependencyClosureRef:mandate.dependencyClosureRef,evidenceCutRef:mandate.evidenceCutRef,
  protectionRef:mandate.protectionRef,original:{booked:bookedRecordCommitment(actuallyBooked),subjectRef:actuallyBooked.subjectRef,effectRef:actuallyBooked.effectRef},
  replacement:replacement===null?null:replacementSummary(replacement),
  independentInstruction:mandate.correctedEntitlementRef};
}
export function correctionRelationCommitment(binding){return digest('independent-exact-original-to-replacement-relation',binding);}
export function prepareFictionalAdjustment(input,trust={}){
 try{
   ok(fields(input,['mandate','actuallyBooked','replacement','currentPredecessor']),'invalid-fictional-correction-envelope');
   const {mandate,actuallyBooked,currentPredecessor}=structuredClone({mandate:input.mandate,actuallyBooked:input.actuallyBooked,currentPredecessor:input.currentPredecessor});
   const replacement=input.replacement;
   const p=prepareCorrection(mandate,{pinCorrection:trust.pinCorrection});
   ok(p.status==='private-correction-reconciliation-required',p.reason??'unapproved-correction');
   ok(hex(currentPredecessor)&&p.expectedAccountingPredecessor===currentPredecessor&&
      match(trust.resolveCurrentPredecessor,{realm:REALM,scope:mandate.scope},currentPredecessor),'stale-or-unverified-accounting-predecessor');
   ok(fields(actuallyBooked,['realm','scope','policy','predecessor','scale','minor','postingProofRef','subjectRef','effectRef'])&&actuallyBooked.realm===REALM&&
      actuallyBooked.scope===mandate.scope&&actuallyBooked.policy===mandate.originalPolicy&&
      hex(actuallyBooked.predecessor)&&typeof actuallyBooked.scale==='string'&&/^10{0,6}$/.test(actuallyBooked.scale)&&
      whole(actuallyBooked.minor)&&[actuallyBooked.postingProofRef,actuallyBooked.subjectRef,actuallyBooked.effectRef].every(hex),'invalid-actually-booked-fictional-record');
   const booked=bookedRecordCommitment(actuallyBooked);
   ok(booked===mandate.originalBookedAwardRef&&
      match(trust.resolveBookedRecord,{realm:REALM,scope:mandate.scope,booked,at:currentPredecessor},booked),
      'original-booked-total-not-authenticated-at-predecessor');
   const original=BigInt(actuallyBooked.minor);
   const relation=()=>{
     const binding=correctionRelationBinding({mandate,actuallyBooked,currentPredecessor,replacement});
     const ref=correctionRelationCommitment(binding);
     ok(match(trust.resolveCorrectionRelation,binding,ref),'no-independent-original-to-replacement-relation');
     return ref;
   };
   if(mandate.kind==='ownership-only'){
     ok(replacement===null,'ownership-correction-must-not-reprice');
     return frozen({...BASE,status:'HYPOTHETICAL-CORRECTION',kind:mandate.kind,scope:mandate.scope,mandate:p.plan,
       originalBookedAwardRef:booked,currentPredecessor,relation:relation(),quantized:{scale:actuallyBooked.scale,reverse:String(-original),
        replace:String(original),net:'0'},replacement:null,accountingInstructions:p.instructions});
   }
   ok(verifiedScores.has(replacement)&&replacement.verified.scope===mandate.scope&&
      replacement.verified.contractPolicy===mandate.applicableHistoricalPolicy&&replacement.quantized.scale===actuallyBooked.scale&&
      correctedEntitlementCommitment(replacement)===mandate.correctedEntitlementRef,'unsupported-or-differently-bound-replacement');
   const recomputed=BigInt(replacement.quantized.delta);
   return frozen({...BASE,status:'HYPOTHETICAL-CORRECTION',kind:mandate.kind,scope:mandate.scope,mandate:p.plan,
      originalBookedAwardRef:booked,currentPredecessor,relation:relation(),quantized:{scale:actuallyBooked.scale,reverse:String(-original),
       replace:String(recomputed),net:String(recomputed-original)},replacement:replacementSummary(replacement),accountingInstructions:p.instructions});
 }catch(e){return hold(e.message);}
}
export {correctionCommitment};
