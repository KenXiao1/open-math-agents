/** Reuses the frozen V2 policy and V1 collective engines; does not price evidence itself. */
import {scoreFictional,ruleCommitment,quoteCommitment,digest,filingBandChallenge,SCHEMA} from './frozen/scoring.mjs';
import {projectionCommitment,evaluateTransition,measuredStateQuery,measuredStateCommitment,
 transitionCommitment,emptyScopeCommitment} from './frozen/collective.mjs';
import {compareAllocations} from './exact/allocation.mjs';
import {read,sub,wire} from './exact/arith.mjs';
import {baselineDatum} from './assays.mjs';
import {ADDITIVE_POLICY_VERSION,additiveProposal,CATEGORY_ADDITIVE,CATEGORY_POLICY_VERSIONS,SUBSTANTIVE_ADDITIVE,categoryProposal,defaultCategoryPolicy} from './proposed-policy.mjs';
import {checkOperation,economicEffects,isNeutralPrefixCut} from './effect-transition.mjs';
import {basics,hash,need,REALM,same,SHA,shape,sorted,uniq,WHOLE} from './wire.mjs';
const asString=x=>x.n+'/'+x.d;
const fromString=x=>{const [n,d]=x.split('/');return {n,d};};
const zero='0/1';
const delta=(before,after)=>asString(wire(sub(read(fromString(after)),read(fromString(before)))));
const hasFn=v=>v?.status==='HYPOTHETICAL'&&v.unit==='fictional-index'&&v.posting===false&&
 ['allocation','ownership','entitlement','points'].every(k=>v[k]===null);
const amount=v=>{read(v);return asString(v);};
const fixed=x=>y=>x===y?x:null;
const checkSegment=(x,max=512n)=>shape(x,['lo','hi','linear','quadratic','denominator','anchorRef'])&&
 [x.lo,x.hi,x.linear,x.quadratic,x.denominator].every(WHOLE)&&SHA(x.anchorRef)&&
 BigInt(x.hi)>BigInt(x.lo)&&BigInt(x.hi)<=max&&BigInt(x.denominator)>0n&&
 (BigInt(x.linear)>0n||BigInt(x.quadratic)>0n);
const noHold=reason=>({...basics,status:'HOLD',reason,quotes:[]});
function selectedPolicy(admitted,trust,selector){
 const options=admitted.bundle.policies.map(p=>trust.check('policy',p));
 need(uniq(options.map(x=>x.version)),'competing-normative-policy-versions');
 if(admitted.categoryReference){
  if(!admitted.categoryReference.priced)return null;
  need(options.every(x=>CATEGORY_POLICY_VERSIONS.includes(x.version)),
   'incompatible-category-policy-roster');
  selector??=options.some(x=>x.version===SUBSTANTIVE_ADDITIVE)?SUBSTANTIVE_ADDITIVE:defaultCategoryPolicy(admitted.frame);
 }
 const s=options.find(q=>q.version===selector);
 if(!s)return null;
 const {frame:f,axis:a}=admitted;
 need(shape(s,['profile','realm','version','status','scope','frame','clock','from','until','methodology','base','tail','scale'])&&
  s.status==='proposed-only'&&typeof s.version==='string'&&/^[a-z0-9-]{1,60}$/.test(s.version)&&
  s.scope===f.scope&&s.frame===f.id&&s.clock===f.clock&&SHA(s.methodology)&&
  WHOLE(s.from)&&WHOLE(s.until)&&BigInt(s.from)<BigInt(s.until)&&
  /^10{0,6}$/.test(s.scale)&&typeof s.scale==='string','incompatible-independent-proposed-rule');
 if(CATEGORY_POLICY_VERSIONS.includes(selector)){
  need(admitted.categoryReference,'category-policy-requires-enrolled-category');
  const expected=categoryProposal(f,selector,{from:s.from,until:s.until});
  need(Object.keys(expected).every(key=>same(s[key],expected[key])),'incompatible-category-reference-contract');
 }else if(selector===ADDITIVE_POLICY_VERSION){
  const expected=additiveProposal(f,{from:s.from,until:s.until});
  need(Object.keys(expected).every(key=>same(s[key],expected[key])),'incompatible-additive-reference-contract');
 }else{
  need(checkSegment(s.base)&&s.base.lo==='0'&&
   (s.tail===null||checkSegment(s.tail)&&s.tail.lo===s.base.hi),'incompatible-independent-proposed-rule');
 }
 const origin=f.baseline!==null?baselineDatum(f).quantity:'0';
 const policy={schema:SCHEMA,realm:REALM,version:s.version,scope:f.scope,contractPolicy:hash('immutable-proposed-rule',s),
  axis:a,origin,base:s.base,exception:s.tail,scale:s.scale};
 // Policy applies to independently bound *original* receipt intervals, not observed verification times or publication dates.
 for(const stage of admitted.approved){
  need(Object.values(stage.mathematicalReceiptMap).every(a=>BigInt(s.from)<=BigInt(a.lo)&&BigInt(a.hi)<BigInt(s.until)),
   'original-receipt-interval-not-entirely-in-one-proposed-policy-window');
 }
 return {bound:s,policy};
}
function normalizedSnapshot(admitted,v,s){
 const f=admitted.frame;
 const observed=v.reserved.filter(z=>s.effect_status[z.id]==='supported'&&(f.baseline!==null||z.quantity!=='0'));
 const audit=v.reserved.map(z=>{
  const rr=s.supporting_routes[z.id];
  need(Array.isArray(rr)&&rr.every(key=>v.routeMeasures[key]?.some(x=>x.id===z.id&&x.quantity===z.quantity)&&
   s.route_status[key]?.outputs[z.id]?.proposition===z.proposition),'untethered-active-route-or-mismatched-quantity');
  return {...z,state:s.effect_status[z.id],supports:rr,supportEvidence:rr.map(r=>v.mathematicalReceiptMap[r])};
 });
 const unresolved=!s.source_population_complete||!s.all_route_dispositions_resolved||!s.dependency_complete||s.bounded_hold||
  v.reserved.some(z=>s.effect_status[z.id]==='unresolved');
 const scopeAdmissible=unresolved?'hold':'evaluated';
 return {...v,admission:scopeAdmissible,verifiedAgainst:'lts.fictional.partial-support/1',effectAudit:audit,observed,
  routeDispositions:Object.fromEntries(Object.entries(s.route_status).map(([id,z])=>[id,{
   verification:z.verification,reliance:z.reliance,display:z.display,wasInvalidated:z.was_invalidated,
   originalReceipt:z.original_receipt,attempt:z.checker_attempt,outputs:z.outputs
  }]))};
}
function state(admitted, v){
 const {frame:f,axis}=admitted,s=f.scope, baseline=v===null;
 let measured, audit;
 if(f.baseline!==null){
  const origin=baselineDatum(f);
  const known=v===null?[]:v.observed;
  measured=[...known,origin].sort((a,b)=>{
   const d=BigInt(a.quantity)-BigInt(b.quantity);
   return d<0n?-1:d>0n?1:(a.id<b.id?-1:a.id>b.id?1:0);
  }).slice(0,1);
  audit=Object.values(Object.fromEntries([origin,...(v?.reserved??[])].map(a=>[a.id,a])));
 }else{measured=v?.observed??[];audit=v?.reserved??[];}
 const measuredSet=new Set(measured.map(a=>a.id));
 const source=baseline?admitted.originRef:v.latest;
 const records=audit.map(z=>({
  id:hash('frozen-effect-row-identity',{frame:f.id,atom:z.id}),scope:s,
  status:measuredSet.has(z.id)?'candidate':'withdrawn',
  evidenceDigest:hash('frozen-exact-effect-evidence',{frame:f.id,proof:z.proposition,source,
   supports:(v?.effectAudit.find(x=>x.id===z.id)?.supports??[]),checkedSnapshot:v?.supportCut??null}),
  kind:'fictional-support-backed-normalized-row'
 })).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 need(records.length<=120,'bounded-frozen-projection-capacity');
 const projection={profile:'lts.integrated-candidate/8',status:'evaluated-synthetic',posting:false,nonposting:true,syntheticOnly:true,
  historical:false,officialEligibility:null,entitlement:null,points:null,valuation:null,ownership:null,allocation:null,
  inputDigest:source,candidateDigest:hash('normalization-of-exact-frozen-support',
   {frame:f.id,source,supportCut:v?.supportCut??null,records,measured}),
  local:[{scope:s,status:v?.admission??'evaluated'}],records};
 const byId=new Map(records.map(a=>[a.id,a]));
 const atoms=measured.map(z=>{
  const row=byId.get(hash('frozen-effect-row-identity',{frame:f.id,atom:z.id}));
  return {row:row.id,evidenceDigest:row.evidenceDigest,axis:axis.id,atom:z.id,quantity:z.quantity,
   relationRef:hash('licensed-semantic-effect-relation',{frame:f.id,atom:z.id,proof:z.proposition,cut:source})};
 }).sort((a,b)=>a.atom<b.atom?-1:a.atom>b.atom?1:0);
 return {projection,atoms,source};
}
function claimWindow(v, normative){
 const candidates=Object.values(v.mathematicalReceiptMap);
 return {clock:normative.clock,receiptLo:candidates.map(a=>BigInt(a.lo)).reduce((a,b)=>a<b?a:b).toString(),
  receiptHi:candidates.map(a=>BigInt(a.hi)).reduce((a,b)=>a>b?a:b).toString(),policyFrom:normative.from,policyUntil:normative.until};
}
function comparisonFor(before,after,admitted,v,p){
 const k={
  scope:admitted.frame.scope,beforeDigest:projectionCommitment(before.projection),afterDigest:projectionCommitment(after.projection),
  beforePolicy:p.policy.contractPolicy,afterPolicy:p.policy.contractPolicy,
  subjectRef:hash('exact-bounded-comparison-subject',{frame:admitted.frame.id,subject:admitted.frame.subject}),
  comparisonRef:admitted.frame.id,
  window:claimWindow(v,p.bound),
  windowRef:hash('verified-original-receipt-window',{roles:v.roles,tick:v.tick,frame:admitted.frame.id}),
  triggerRef:v.certifiedDisposition,dependencyRef:v.supportCut,coverageRef:v.population,
  partitionRef:hash('signed-and-executed-exact-effect-partition',{frame:admitted.frame.id,before:before.atoms,after:after.atoms,
   baseline:before.source,successor:after.source,workbook:v.effectAudit.map(({state,id,supports})=>({state,id,supports}))}),
  roleEvidenceRef:v.roles,axes:[admitted.axis],beforeAtoms:before.atoms,afterAtoms:after.atoms
 };
 return {before:before.projection,after:after.projection,contract:k};
}
function verifiedComparison(c,admitted){
 const k=c.contract;
 const states=['before','after'].map(z=>[measuredStateQuery(k,z),measuredStateCommitment(k,z)]);
 const trust={pinTransition:fixed(transitionCommitment(k)),
  resolveMeasuredState:q=>states.find(([z])=>same(z,q))?.[1]??null,
  pinEmptyScope:k.beforeAtoms.length===0&&c.before.inputDigest===admitted.originRef?fixed(emptyScopeCommitment(k)):null};
 const base=evaluateTransition(c,trust);
 need(base.status==='rate-free-comparison','frozen-comparison-hold:'+String(base.reason));
 return {trust,base};
}
function adapters(c,v,p,admitted,installation){
 const k=c.contract;
 const {trust,base}=verifiedComparison(c,admitted);
 const a=base.deltas[0];
 const rule=ruleCommitment(p.policy), resolved={realm:REALM,scope:k.scope,contractPolicy:p.policy.contractPolicy,axis:admitted.axis};
 const effectSetDigest=digest('fictional-semantic-residual',{scope:k.scope,axis:admitted.axis,added:a.added,removed:a.removed});
 const quote=quoteCommitment(p.policy,{...base,effectSetDigest},rule);
 let approvedTail=null;
 // Tail attestation is per authenticated frame, active population cut and proposed rule, not part of a caller amount.
 const tail=p.policy.exception;
 const x=a.better==='decrease'?BigInt(p.policy.origin)-BigInt(a.after):BigInt(a.after);
 if(tail!==null&&x>BigInt(p.policy.base.hi)){
  const matches=admitted.bundle.tails.map(z=>installation.check('tail',z)).filter(z=>z.cut===v.latest&&z.version===p.policy.version);
  if(matches.length===1){
   const z=matches[0];
   need(shape(z,['profile','realm','scope','frame','version','cut','baseAnchor','tailAnchor','analysisRef'])&&
    z.scope===k.scope&&z.frame===admitted.frame.id&&z.baseAnchor===p.policy.base.anchorRef&&
    z.tailAnchor===tail.anchorRef&&SHA(z.analysisRef),'wrong-independent-tail-evidence');
   approvedTail=digest('fictional-exceptional-measurement-approval',{quote,rule,anchorRef:tail.anchorRef});
  }
 }
 return {
  ...trust,resolveRule:q=>same(q,resolved)?rule:null,pinQuote:fixed(quote),
  pinExceptional:approvedTail===null?null:fixed(approvedTail)
 };
}
function evaluateExact(c,v,p,admitted,installation){
 const trust=adapters(c,v,p,admitted,installation);
 const result=scoreFictional({comparison:c,policy:p.policy},trust);
 need(hasFn(result),'frozen-score-hold:'+String(result.reason??result.status));
 return result;
}
export function scoreAdmitted(admitted,support,installation,selector){
 const normalized=support.map((s,j)=>normalizedSnapshot(admitted,admitted.approved[j],s));
 const audit=normalized.map(({revision,latest,admission,effectAudit,routeDispositions})=>({
  revision,cut:latest,admission,effectAudit,routeDispositions}));
 const reviewedCuts=[];
 try{
  need(normalized.every(x=>x.admission==='evaluated'),'incomplete-or-unresolved-exact-support-cut');
  const p=selectedPolicy(admitted,installation,selector);
  if(!p)return {...noHold('no-authorized-ordinary-proposed-rule-for-exact-frame'),recognized:true,unpriced:true,support:audit};
  const {frame:f,axis}=admitted; const directed=axis.aggregation==='single-measure';
  const zeroState=state(admitted,null), later=normalized.map(v=>state(admitted,v));
  const comparator=directed?zeroState.atoms[0].atom:null;
  const effect_id=hash('collective-effect-frame',{scope:f.scope,frame:f.id,axis});
  const priorEffects=new Set(), qs=[], neutralCuts=[];
  let old=zeroState, prior=zero, beforeQuote=null, precedingMeasurement=null;
  for(const [j,v] of normalized.entries()){
   const next=later[j], {supported,added,removed}=economicEffects(old.atoms,next.atoms,comparator);
   const directInput=comparisonFor(old,next,admitted,v,p);
   const {base:rateFreeDirect}=verifiedComparison(directInput,admitted);
   const {before,after,orientedDelta,unit}=rateFreeDirect.deltas[0];
   const reviewed={revision:v.revision,cut:v.latest,basis:'authenticated-cut-order',
    comparison:rateFreeDirect.comparison,before,after,orientedDelta,unit};
   reviewedCuts.push(reviewed);
   // The absolute-value endpoint under the independently proved empty original baseline is rerun,
   // never read from a caller instruction, named-case result, booked amount or prior quoted cache.
   const reconstructed=evaluateExact(comparisonFor(zeroState,next,admitted,v,p),v,p,admitted,installation);
   const endpoint=amount(reconstructed.exact.after);
   const step=delta(prior,endpoint);
   if(v.operation==='grow'&&j>0){
    const previous=normalized[j-1];
    const latestOriginal=Object.values(previous.mathematicalReceiptMap).map(x=>BigInt(x.hi)).reduce((a,b)=>a>b?a:b);
    need(added.every(atom=>{
     const x=v.effectAudit.find(z=>z.id===atom);
     return x&&x.supportEvidence.length>0&&x.supportEvidence.every(r=>BigInt(r.lo)>latestOriginal);
    }),'earlier-or-ambiguous-original-receipt-needs-historical-reconstruction');
   }
   // A negative transition is an authentic rate-free comparison but not accepted
   // as an ordinary positive award by the frozen scoring rule. Verify the actual
   // preceding and successor measured state independently of the reprice baseline.
   need(rateFreeDirect.beforeState===(precedingMeasurement??reconstructed.verified.beforeState)&&
    rateFreeDirect.afterState===reconstructed.verified.afterState,
    'discontinuous-actual-before-or-after-measurement');
   let direct=null;
   if(directed?rateFreeDirect.comparison!=='regression':removed.length===0){
    direct=evaluateExact(directInput,v,p,admitted,installation);
    need(amount(direct.exact.before)===prior&&amount(direct.exact.after)===endpoint&&asString(direct.exact.delta)===step,
     'direct-and-reconstructed-frozen-score-divergence');
   }
   precedingMeasurement=rateFreeDirect.afterState;
   if(qs.length===0&&supported.length===0&&isNeutralPrefixCut(v.operation,j,rateFreeDirect.comparison,step)){
    neutralCuts.push(reviewed);
    old=next;
    continue;
   }
   checkOperation(v,j,added,removed,step,priorEffects,directed);
   const firstAfterNeutral=qs.length===0&&neutralCuts.length>0;
   need(!firstAfterNeutral||v.operation==='grow','first-positive-after-neutral-needs-signed-growth');
   const atoms=sorted([...new Set([
    ...(directed?[comparator]:[]),...v.reserved.filter(z=>directed||z.quantity!=='0')
     .flatMap(z=>z.reservation?[z.id,z.reservation]:[z.id])
   ])]);
   need(atoms.length<=64,'bounded-exact-ledger-reservation-roster');
   const authored={
    profile:'lts.nonposting-valued-effect/1',realm:REALM,frozen_entry:SCHEMA,scope:f.scope,frame_id:f.id,
    policy_id:p.policy.contractPolicy,policy:p.policy.version,effect_id,
    revision:v.revision,operation:firstAfterNeutral?'establish':v.operation,baseline:prior,successor:endpoint,delta:step,
    method:direct?'exact-frozen-transition-and-independent-reconstruction':'recomputed-same-frame-counterfactuals',
    semantic_family:axis.family,measurement_unit:axis.unit,unit:'fictional-index',policy_version:p.policy.version,
    atoms,
    supported_atoms:sorted(supported),added_atoms:sorted(added),removed_atoms:sorted(removed),
    effect_assets:v.effectAudit.map(({id,label,proposition,state,supportEvidence})=>({id,label,proposition,state,supportEvidence})),
    exact_measured_before:before,exact_measured_after:after,
    reconstruction_measured_before:reconstructed.verified.deltas[0].before,
    transition:reconstructed.verified.transition,
    before_state:qs.at(-1)?.after_state??reconstructed.verified.beforeState,after_state:reconstructed.verified.afterState,
    reconstruction_baseline_state:reconstructed.verified.beforeState,reconstruction_after_state:reconstructed.verified.afterState,
    evidence_installation:installation.id,
    direct_transition:rateFreeDirect.transition,rule_id:reconstructed.rule,engine_quote:reconstructed.quote,
    frozen_hypothesis:reconstructed.frozenCheck?.hypothesis??null,transition_mandate:v.certifiedDisposition,
    evidence_cut:v.latest,evidence_predecessor:v.previous,retained_support_cut:v.supportCut,
    ...(firstAfterNeutral?{signed_operation:v.operation,measured_before_state:rateFreeDirect.beforeState}:{}),
    coverage_evidence:v.population,factual_role_evidence:v.roles,prior_quote_id:beforeQuote,source_partition:reconstructed.verified.partition,
    posting:false,officialPoints:null,valuation_authority:null,allocation_authority:null,booking_authority:null,publication_authority:null
   };
   const quote={quote_id:hash('exact-derived-nonposting-quote',authored),...authored};
   qs.push(quote);
   added.forEach(a=>priorEffects.add(a));
   old=next;prior=endpoint;beforeQuote=quote.quote_id;
  }
  need(qs.length>0,'establish-requires-exact-first-positive-eligible-cut');
  admitted.assertCurrent();
  return {...basics,status:'SUPPORTED-FICTIONAL-PORTFOLIO',scope:f.scope,frame_id:f.id,selected_policy:p.bound.version,
   restaging_only:true,consumption_requires_reauthorization:true,source_complete:true,recognized:true,unpriced:false,
   source_head:admitted.authority,support:audit,quotes:qs,...(neutralCuts.length>0?{reviewed_cuts:neutralCuts}:{})};
 }catch(e){return {...noHold(e.message),recognized:normalized.every(z=>z.admission==='evaluated'),
  unpriced:true,support:audit,...(reviewedCuts.length>0?{reviewed_cuts:reviewedCuts}:{}),
  ...(e.message==='establish-requires-exact-first-positive-eligible-cut'&&normalized.length===reviewedCuts.length&&
   reviewedCuts.length>0&&reviewedCuts.every(c=>c.orientedDelta==='0')?{verified_zero_additional_benefit:true}:{})};}
}
export function compareApprovedPolicies(admitted,support,i){
 const comparisons=admitted.bundle.policies.map(p=>i.check('policy',p)).map(p=>p.version);
 let allocation=null;
 if(admitted.bundle.simulation!==null){
  const c=i.check('simulation',admitted.bundle.simulation);
  need(shape(c,['profile','realm','scope','frame','currentCut','status','weights'])&&
   c.scope===admitted.frame.scope&&c.frame===admitted.frame.id&&c.currentCut===admitted.approved.at(-1).latest&&
   c.status==='hypothetical-weights-only-separate-from-beneficial-ownership','unbound-simulation-only-weight-evidence');
  allocation=c;
 }
 const policies=comparisons.map(policy=>{
   const s=scoreAdmitted(admitted,support,i,policy);
   return {policy,...s,exact_fractional_challengers:s.status==='SUPPORTED-FICTIONAL-PORTFOLIO'&&allocation
    ?s.quotes.map(x=>({revision:x.revision,quote:x.quote_id,division:compareAllocations({pool:fromString(x.successor),weights:allocation.weights})}))
    :null};
  });
 const additive=policies.find(p=>[ADDITIVE_POLICY_VERSION,CATEGORY_ADDITIVE,SUBSTANTIVE_ADDITIVE].includes(p.policy));
 const bandSize=admitted.axis.aggregation==='disjoint-sum'?additive?.quotes.at(-1)?.supported_atoms.length:null;
 return {...basics,status:'PRIVATE-NONPOSTING-POLICY-SIMULATION',source:'same-independently-attested-fictional-population',
  notes:['Measurement is evidence; point scale, curve, allocation, and exceptional anchors are normative proposals.',
   'No cross-family or cross-frame aggregation, official rate, ownership inference, authorization or protected-obligation change.',
   'Equal endpoints make total differences partition-neutral; nonlinear marginal credit can still depend on genuine order.'],
  policies,...(additive?{filing_band_challenger:bandSize>0&&bandSize<=34?{
   same_supported_atoms:bandSize,one_filing:filingBandChallenge([bandSize]),
   one_filing_per_atom:filingBandChallenge(Array(bandSize).fill(1))
  }:null}:{})};
}
