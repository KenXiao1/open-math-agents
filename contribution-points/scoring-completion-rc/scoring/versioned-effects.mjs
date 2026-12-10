/** Reconstruct a reviewed finite observation. This gives no booking or publication authority. */
import {datum,measureWitness,validateDomain} from './assays.mjs';
import {categoryContract} from './category-contracts.mjs';
import {hash,ID,need,same,shape,sorted} from './wire.mjs';

const assays={A01:'finite-root/v1',F02:'finite-catalogue-dedup/v2',F03:'catalogue-resolution/v1'};
const completion='completion';

export function inspectVersionedWitness(input){
 need(shape(input,['epoch','category','subject','domain','coordinate','witness'])&&
  [completion,'substantive'].includes(input.epoch)&&Object.hasOwn(assays,input.category)&&
  ID(input.subject)&&(input.epoch!==completion||input.category!=='F02'),'unsupported-reservation-observation');
 const {epoch,category,subject,domain,coordinate,witness}=input;
 const assay=assays[category];
 const frame={category,subject,domain,assay};
 categoryContract(frame);
 validateDomain(assay,domain,category);
 if(category==='F03')need(domain.tasks.length===1,'reservation-observation-requires-one-enrolled-lookup');

 const current=datum(frame,coordinate,witness);
 let claim, historicalGuarantee;
 if(category==='A01'){
  const guarantee=measureWitness(frame,coordinate,witness).guarantee;
  claim={family:'finite-root',subject,...guarantee};
  // This is the exact pre-canonical guarantee shipped in the frozen completion source.
  historicalGuarantee={obligation:domain.obligation,result:{truth:guarantee.truth}};
 }else{
  const result=category==='F03'?domain.tasks[0].required:domain.obligation.required;
  claim={family:'catalogue-lookup',subject,result};
  if(category==='F03'){
   const {id,...semantics}=domain.tasks[0];
   historicalGuarantee=semantics;
  }
 }

 const historical=epoch===completion;
 const atom=historical?hash('exact-measurement-atom',{subject,assay,guarantee:historicalGuarantee}):current.id;
 // A changed result or polarity still intersects the same assessed slot.
 const components=claim.family==='finite-root'?
  sorted(claim.rows.map(([input])=>hash('versioned-reservation-component',{family:claim.family,subject,input}))):
  [hash('versioned-reservation-component',{family:claim.family,subject})];
 return {atom,reservation:historical?null:current.reservation??null,components,claim,
  evidence:hash('versioned-reservation-observation',input)};
}

export function compareVersionedWitnesses(earlier,later){
 const left=inspectVersionedWitness(earlier), right=inspectVersionedWitness(later);
 const shared=left.components.filter(key=>right.components.includes(key));
 const remaining=right.components.filter(key=>!shared.includes(key));
 let relation;
 if(left.claim.subject!==right.claim.subject)relation='different-subject';
 else if(left.claim.family!==right.claim.family)relation='incomparable';
 else if(same(left.claim,right.claim))relation='equivalent';
 else if(left.claim.family==='catalogue-lookup')relation='incomparable';
 else if(shared.length===0)relation='disjoint';
 else {
  const prior=new Map(left.claim.rows);
  const agrees=right.claim.rows.every(([member,holds])=>!prior.has(member)||prior.get(member)===holds);
  relation=agrees&&left.claim.truth===right.claim.truth?'partial-overlap':'incomparable';
 }
 return {relation,shared,remaining,earlier:left,later:right};
}
