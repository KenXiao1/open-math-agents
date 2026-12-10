import {ASSAYS,datum,expectedBaseline,isSubstantiveAssay,validateDomain} from './assays.mjs';
import {categoryContract} from './category-contracts.mjs';
import {FINITE_OBLIGATIONS} from './finite-obligations.mjs';
import {arr,authenticInstallation,canonical,hash,ID,need,PROFILE,REALM,same,SC,SHA,shape,sorted,supportHash,uniq,WHOLE} from './wire.mjs';
const frozenProfile='lts.fictional.partial-support/1';
const ops=['establish','grow','restatement','correction','withdraw','reaffirm'];
const roles=['author','checked-support','proof-improver','method-demonstrator','reader','integrator','reviewer'];
const statusKeys={
 verification:['verified','invalidated','unresolved'],
 reliance:['authorized','withdrawn','unresolved'],
 display:['allowed','withdrawn','unresolved']
};
export const frameId=f=>hash('immutable-comparison-frame',f);
export const enrolledCategoryContext=f=>hash('closed-category-assay-context',
 {subject:f.subject,assay:f.assay,domain:f.domain,baseline:f.baseline});
export const routeId=(frame,r)=>'fixture:'+hash('exact-route-identity',{frame,occurrence:r.occurrence,member:r.member,attempt:r.attempt});
export const artifactId=(frame,facts)=>hash('actual-fictional-artifact',{frame,facts});
export const body=(x={})=>({profile:PROFILE,realm:REALM,...x});
export const rootHead=f=>hash('empty-comparison-head',f);
export const cutHead=(p,c,r,t)=>hash('ordered-evidence-cut',{population:p,checker:c,receipt:r,transition:t});
export const enrollmentToRaw=r=>Object.fromEntries(Object.entries(r).filter(([k])=>k!=='id'));
export function loadFrame(b,installation){
 const signed=installation.check('registry',b.registry);
 const category=Object.hasOwn(signed.frame??{},'category');
 need(shape(signed,['profile','realm','frame','originCensus'])&&shape(signed.frame,
  ['id','scope','subject','assay','domain','clock','baseline','coverage_id',...(category?['category']:[])])&&SC(signed.frame.scope)&&
  ID(signed.frame.subject)&&ID(signed.frame.clock)&&SHA(signed.frame.coverage_id)&&
  typeof signed.frame.assay==='string'&&signed.frame.id===frameId(enrollmentToRaw(signed.frame)),
  'invalid-immutable-typed-frame');
 const f=signed.frame;
 const categoryReference=category?categoryContract(f):null;
 need(Object.hasOwn(ASSAYS,f.assay)&&(category||!Object.hasOwn(FINITE_OBLIGATIONS,f.assay)&&!isSubstantiveAssay(f.assay)),'invalid-immutable-typed-frame');
 need(!categoryReference||categoryReference.family===ASSAYS[f.assay].family,'wrong-enrolled-category-family');
 validateDomain(f.assay,f.domain,f.category);
 if(f.category==='F03')need(f.domain.tasks.length===1,'category-requires-one-exact-lookup-context');
 need(shape(signed.originCensus,['state','milestone','source','scope','frame'])&&
  signed.originCensus.state==='independently-reviewed-empty-prior-submissions-in-enrolled-comparison'&&
  signed.originCensus.scope===f.scope&&signed.originCensus.frame===f.id&&
  WHOLE(signed.originCensus.milestone)&&SHA(signed.originCensus.source),'missing-exact-origin-assertion');
 const baseline=expectedBaseline(f.assay);
 need(f.baseline===baseline,baseline===null?'unexpected-count-baseline':'missing-directed-metric-baseline');
 const ax={id:'axis:'+ASSAYS[f.assay].family,frame:f.id,...ASSAYS[f.assay]};
 return {frame:f,axis:ax,origin:signed.originCensus,originRef:hash('scope-origin-record',signed.originCensus),categoryReference};
}

const allFor=(z,extras)=>shape(z,['profile','realm','scope','frame','revision','previous',...extras]);
const pKey=r=>[r.occurrence,r.member,r.artifact].join('|');
function exactRoute(f,r){
 need(shape(r,['id','occurrence','member','attempt','artifact','consumed','context','capture','guard','facts'])&&
  [r.occurrence,r.member,r.attempt].every(ID)&&
  [r.artifact,r.consumed,r.context,r.capture,r.guard].every(SHA)&&arr(r.facts,1,16)&&
  r.id===routeId(f.id,r)&&r.artifact===artifactId(f.id,r.facts)&&r.consumed===r.artifact&&
  r.guard===hash('fixture-same-attempt-guard',{frame:f.id,subject:f.subject,artifact:r.artifact,context:r.context}),
  'unbound-exact-artifact-or-guard');
 if(Object.hasOwn(f,'category'))need(r.context===enrolledCategoryContext(f),'incompatible-enrolled-category-checked-context');
 const fs=r.facts.map(b=>{
  need(shape(b,['coordinate','witness','requires','dependency_complete'])&&
   typeof b.coordinate==='string'&&arr(b.requires,0,16)&&typeof b.dependency_complete==='boolean','invalid-checked-witness');
  need(b.requires.every(d=>shape(d,['route','effect','commitment','proposition'])&&ID(d.route)&&
   [d.effect,d.commitment,d.proposition].every(SHA)),'unbound-required-route');
  return {...datum(f,b.coordinate,b.witness),requires:b.requires,dependency_complete:b.dependency_complete};
 });
 need(uniq(fs.map(x=>x.id)),'repeated-canonical-output-in-attempt');
 return fs;
}
export function admit(bundle,i){
 need(authenticInstallation(i),'unknown-offline-trust-installation');
 const b=JSON.parse(canonical(bundle));
 need(shape(b,['registry','stages','policies','tails','simulation'])&&
  arr(b.stages,1,20)&&arr(b.policies,0,12)&&arr(b.tails,0,20),'invalid-portable-evidence-envelope');
 const e=loadFrame(b,i), f=e.frame;
 const claimForm=['occurrence','member','artifact','receipt','lo','hi','roles'];
 const origCut=rootHead(f.id), all=new Map(), reserved=new Map(), receiptFacts=new Map(), receiptRelations=new Map(), approvalHistory=[];
 let latest=origCut, latestV4=null, latestClock=e.origin.milestone;
 for(const [j,z] of b.stages.entries()){
  need(shape(z,['population','receipt','checker','transition']),'invalid-cut-roster');
  const p=i.check('population',z.population), r=i.check('receipt',z.receipt),
   c=i.check('checker',z.checker), t=i.check('transition',z.transition);
  const revision=String(j+1);
  need([p,r,c,t].every(bit=>bit.scope===f.scope&&bit.frame===f.id&&bit.revision===revision&&bit.previous===latest),
   'wrong-cut-scope-or-predecessor');
  need(allFor(p,['tick','complete','expectedRoster','observedRoster','newRoutes','populationSource'])&&
   WHOLE(p.tick)&&BigInt(latestClock)<BigInt(p.tick)&&p.complete===true&&SHA(p.populationSource)&&
   arr(p.expectedRoster,1,120)&&arr(p.observedRoster,1,120)&&p.expectedRoster.every(ID)&&
   same(p.expectedRoster,sorted(p.expectedRoster))&&uniq(p.expectedRoster)&&
   same(p.expectedRoster,p.observedRoster)&&arr(p.newRoutes,0,24),'incomplete-independent-population');
  need(allFor(c,['population','dispositions'])&&c.population===hash('authenticated-population',p)&&
   arr(c.dispositions,1,120)&&uniq(c.dispositions.map(a=>a.route))&&
   c.dispositions.every(d=>shape(d,['route','artifact','guard','attempt','verification','reliance','display','decisionReason'])&&
    ID(d.route)&&SHA(d.artifact)&&SHA(d.guard)&&ID(d.attempt)&&ID(d.decisionReason)&&
    Object.entries(statusKeys).every(([k,vals])=>vals.includes(d[k]))),'invalid-independent-checker-dispositions');
  need(allFor(r,['population','claims'])&&r.population===c.population&&arr(r.claims,1,120)&&
   r.claims.every(a=>shape(a,claimForm)&&[a.occurrence,a.member,a.receipt].every(ID)&&SHA(a.artifact)&&
    WHOLE(a.lo)&&WHOLE(a.hi)&&BigInt(e.origin.milestone)<BigInt(a.lo)&&BigInt(a.lo)<=BigInt(a.hi)&&
    BigInt(a.hi)<=BigInt(p.tick)&&arr(a.roles,1,12)&&
    a.roles.every(q=>shape(q,['participant','role','proof'])&&ID(q.participant)&&roles.includes(q.role)&&SHA(q.proof))&&
    uniq(a.roles.map(q=>q.participant+':'+q.role)))&&uniq(r.claims.map(pKey)),'incomplete-receipt-or-role-evidence');
  need(uniq(r.claims.map(a=>a.occurrence+'|'+a.member)),'materially-changed-member-requires-distinct-original-occurrence');
  need([...receiptFacts].every(([id,a])=>r.claims.some(n=>pKey(n)===id&&same(n,a))),'rewritten-original-receipt-or-role');
  const exactNew=[], newAtoms=new Map(), newWorks=[], mapped=[], claimMap=new Map(r.claims.map(a=>[pKey(a),a]));
  // One receipt per original occurrence; multiple real members of that same receipt are separate exact rows.
  for(const a of r.claims){
   const stable=[a.receipt,a.lo,a.hi], then=receiptRelations.get(a.occurrence);
   need(!then||same(then,stable),'contradictory-original-receipt');
   const reverse=receiptRelations.get(a.receipt+'#occurrence');
   need(!reverse||reverse===a.occurrence,'cross-original-occurrence-receipt-reuse');
   receiptRelations.set(a.occurrence,stable);receiptRelations.set(a.receipt+'#occurrence',a.occurrence);
  }
  for(const v of p.newRoutes){
   need(!all.has(v.id)&&!exactNew.some(x=>x.id===v.id),'repeated-checked-route');
   const out=exactRoute(f,v);
   const receipt=claimMap.get(pKey(v));
   need(!!receipt,'original-occurrence-member-or-artifact-not-attested');
   if(f.assay==='finite-construction-capability/v2')need(receipt.roles.some(r=>r.role==='method-demonstrator'),'missing-exact-method-demonstrator-role');
   if(f.assay==='finite-joint-assembly/v2')need(receipt.roles.some(r=>r.role==='integrator'),'missing-exact-integrator-role');
   if(f.assay==='finite-research-transfer/v2'){
    for(const fact of v.facts){
     const task=f.domain.tasks.find(t=>t.id===fact.coordinate);
     need(task&&WHOLE(task.cutoff)&&BigInt(task.cutoff)<BigInt(receipt.lo),'research-frontier-not-before-original-receipt');
    }
   }
   for(const a of out){
    if(a.roleConstraint)need(
     receipt.roles.some(r=>r.participant===a.roleConstraint.author&&r.role==='author')&&
     receipt.roles.some(r=>r.participant===a.roleConstraint.verifier&&r.role==='reviewer'),
     'missing-independent-author-and-verifier-receipt-roles');
    if(!reserved.has(a.id)){
     reserved.set(a.id,a);
     newAtoms.set(a.id,{effect:a.id,proposition:a.proposition,family:'fixture:'+e.axis.family,scope:'fixture:'+f.id,label:a.label});
    }else{
     const z=reserved.get(a.id);
     need(z.proposition===a.proposition&&z.quantity===a.quantity&&z.reservation===a.reservation,'semantic-effect-redefinition');
    }
   }
   exactNew.push({...v,out,receipt});
  }
  for(const a of exactNew)all.set(a.id,a);
  need(same(sorted(all.keys()),p.expectedRoster),'exact-population-membership-disagreement');
  const memberRevisions=new Set([...all.values()].map(pKey));
  need(uniq(r.claims.map(pKey))&&r.claims.length===memberRevisions.size&&
   r.claims.every(x=>memberRevisions.has(pKey(x))),'unmatched-receipt-population');
  r.claims.forEach(a=>receiptFacts.set(pKey(a),a));
  for(const z of exactNew){
   const {facts,out,receipt,...v}=z;
   const route={route:v.id,occurrence:v.occurrence,original_receipt:receipt.receipt,member:v.member,artifact:v.artifact,
    checker_attempt:v.attempt,consumed_input:v.consumed,context:v.context,guard:v.guard,capture:v.capture,
    terminal:{guard:'accepted',axioms:'accepted',verdict:'verified'},outputs:out.map(a=>({
     effect:a.id,proposition:a.proposition,dependencies_complete:a.dependency_complete,dependencies:a.requires.map(d=>({
      route:d.route,effect:d.effect,proposition:d.proposition,route_commitment:d.commitment
     }))
    }))};
   mapped.push(route);
   // Register a stable work identity for audit; a changed artifact/member yields its own record.
   const work='fixture:'+hash('reserved-work-frame',{occurrence:v.occurrence,member:v.member,artifact:v.artifact,frame:f.id});
   if(!approvalHistory.some(h=>h.mappedWorkIds.includes(work))&&!newWorks.some(w=>w.work===work)){
    newWorks.push({work,effects:sorted(out.map(a=>a.id))});
   }
  }
  const exactChecker=new Map(c.dispositions.map(d=>[d.route,d]));
  need(same(sorted(exactChecker.keys()),p.expectedRoster),'incomplete-comparable-disposition-census');
  for(const a of all.values()){
   const d=exactChecker.get(a.id);
   need(d.artifact===a.artifact&&d.guard===a.guard&&d.attempt===a.attempt,'checker-identity-disagreement');
  }
  const mathematicalReceiptMap=Object.fromEntries([...all.values()].map(a=>[a.id,
   {occurrence:a.occurrence,member:a.member,attempt:a.attempt,artifact:a.artifact,receipt:a.receipt.receipt,
    lo:a.receipt.lo,hi:a.receipt.hi,roles:a.receipt.roles}]));
  const source={profile:frozenProfile,revision:j+1,predecessor:latestV4,effects:[...newAtoms.values()],works:newWorks,routes:mapped,
   census:[...reserved.keys()].sort().map(effect=>({effect,completeness:'complete',population_evidence:p.populationSource}))};
  const commitments=new Map((approvalHistory.at(-1)?.commitments??[]));
  for(const row of mapped){
   commitments.set(row.route,supportHash(Object.fromEntries(Object.entries(row).filter(([k])=>k!=='outputs'))));
  }
  const decisions={profile:frozenProfile,revision:j+1,predecessor:latestV4,source:supportHash(source),
   dispositions:sorted(exactChecker.keys()).map(key=>{
    const d=exactChecker.get(key);
    return {route:key,commitment:commitments.get(key),verification:d.verification,reliance:d.reliance,display:d.display,
     decision_evidence:hash('independent-checker-cut-disposition',d)};
   })};
  need(allFor(t,['population','receipt','checker','origin','operation','reason'])&&t.population===c.population&&
   t.receipt===hash('authenticated-receipt-and-role-census',r)&&t.checker===hash('authenticated-checker',c)&&
   t.origin===e.originRef&&ops.includes(t.operation)&&ID(t.reason),'invalid-independent-transition-mandate');
  const next=cutHead(p,c,r,t), nextV4=supportHash({profile:frozenProfile,source:supportHash(source),decisions:supportHash(decisions)});
  const routeMeasures=Object.fromEntries([...all].map(([key,z])=>[key,z.out.map(({id,quantity,proposition,label,witnessMethod})=>({
   id,quantity,proposition,label,witnessMethod
  }))]));
  approvalHistory.push({source,decisions,latest:next,previous:latest,tick:p.tick,revision,operation:t.operation,intent:t.reason,
   supportCut:nextV4, reserved:[...reserved.values()].map(({id,quantity,proposition,label,witnessMethod,reservation})=>
    ({id,quantity,proposition,label,witnessMethod,...(reservation&&{reservation})})).sort((a,b)=>a.id.localeCompare(b.id,'en')),
   routeMeasures,mathematicalReceiptMap,certifiedDisposition:hash('independent-transition-mandate',t),commitments:[...commitments],
   mappedWorkIds:newWorks.map(z=>z.work),population:hash('closed-population-exact-census',p),
   roles:hash('closed-current-roles-and-receipts',r)});
  latest=next;latestV4=nextV4;latestClock=p.tick;
 }
 let scopeHead;
 const current=()=>{
  const a=i.current(f.scope);
  need(shape(a,['profile','realm','scope','frame','head','revision'])&&a.scope===f.scope&&a.frame===f.id&&
   a.head===latest&&a.revision===String(approvalHistory.length),'stale-or-conflicting-current-evidence-commitment');
  return hash('current-fictional-head-commitment',a);
 };
 scopeHead=current();
 return {...e,bundle:b,approved:approvalHistory,authority:scopeHead,assertCurrent:current};
}
export function resolveSupport(approved,raw){
 need(arr(raw.ok,approved.length,approved.length),'frozen-support-hold:'+String(raw.hold??'invalid-output'));
 return raw.ok.map((s,j)=>{
  const v=approved[j];
  need(s.profile===frozenProfile&&s.cut===v.supportCut&&s.posting===false&&s.publication_authority===null&&
   s.economic_authority===null,'frozen-support-cut-or-authority-mismatch');
  const matched=v.reserved.every(a=>s.effect_definitions[a.id]?.proposition===a.proposition);
  need(matched&&Object.keys(s.effect_definitions).length===v.reserved.length,'unsupported-complete-effect-set');
  return s;
 });
}
