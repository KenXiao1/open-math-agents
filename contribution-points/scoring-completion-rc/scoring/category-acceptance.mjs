/** Prespecified outcomes for the socket-denied, authenticated category acceptance. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {categoryPlan} from './category-fixtures.mjs';
import {CATEGORY_V5_ARCHIVE_SHA,CATEGORY_V5_REGISTER_SHA} from './category-contracts.mjs';
import {mathematicalControls} from './mathematical-fixtures.mjs';
import {technicalControls,technicalValues} from './technical-fixtures.mjs';
import {versionedCases} from './versioned-cases.mjs';
import {CATEGORY_ADDITIVE,CATEGORY_NONLINEAR,SUBSTANTIVE_ADDITIVE} from './proposed-policy.mjs';

// Expected values use direct hand calculation on the filed finite facts.
// This oracle does not call measurement, support, or numerical functions.
const lastValues={
 A01:'5/3',A02:'4/3',A03:'0/1',A06:'10/3',A07:'15/1',A08:'3/2',A09:'5/3',B02:'5/3',
 B03:'4/3',C06:'3/2',D01:'2/3',D05:'3/2',D07:'3/2',E06:'4/3',F03:'5/4',F06:'4/3',F07:'18/7',
 'A01-disproof':'5/3','A07-split-bound':'15/1','D01-disjoint-obligation':'4/3',
};
const held={
 'A01-incomplete-root':['incomplete-or-false-root-proof',false],
 'A01-changed-context':['incompatible-enrolled-category-checked-context',false],
 'A02-changed-environment':['faithful-formal-interface-or-registered-execution-unproved',false],
 'A07-false-bound':['same-domain-stronger-bound-not-proved',false],
 'A08-divisible-witness':['not-an-exact-counterexample',false],
 'A09-non-equivalence':['non-equivalent-or-vacuous-registered-transport',false],
 'B02-unsound-reduction':['unsupported-or-vacuous-sufficient-reduction',false],
 'B03-applicability-only':['observed-adoption-or-same-task-outcome-unproved',false],
 'B03-changed-task-result':['observed-adoption-or-same-task-outcome-unproved',false],
 'B06-missing-coalition':['incomplete-or-wrong-coalition-counterfactuals',false],
 'D01-renamed-overlap':['overlapping-enrolled-finite-obligations',false],
 'D01-partial-overlap':['overlapping-enrolled-finite-obligations',false],
 'D01-missing-domain-member':['missing-or-wrong-exhaustive-checked-obligation',false],
 'D07-no-semantic-repair':['prior-mismatch-or-restored-fidelity-unproved',false],
 'E06-changed-consumer':['applicability-is-not-observed-use',false],
 'F03-collateral-change':['not-a-preserved-functional-repair',false],
 'F07-matched-zero':['establish-requires-exact-first-positive-eligible-cut',true],
 'A06-incomplete-population':['incomplete-independent-population',false],
 'A06-unsupported-anchor':['incompatible-category-reference-contract',true],
 'A06-outside-envelope':['outside-supported-anchor-envelope',true],
 'A06-inapplicable-clock':['original-receipt-interval-not-entirely-in-one-proposed-policy-window',true],
 A10:['no-authorized-ordinary-proposed-rule-for-exact-frame',true],
 B06:['no-authorized-ordinary-proposed-rule-for-exact-frame',true],
};
const substantiveValues={
 ...technicalValues,A04:'5/3',A05:'5/3',A11:'5/3',B01:'5/3',B04:'5/3',B05:'4/3',B07:'4/3',
 C01:'4/3',C02:'4/3',C03:'4/3',C04:'4/3',C05:'4/3',C07:'4/3',C08:'4/3',
 'A06-new-origin-pair':'10/3','A06-full-enrolled-range':'65/3',
};
for(const [id,value] of Object.entries(technicalValues))substantiveValues[id+'-authenticated-lifecycle']=value;
const substantiveHeld={};
const zeroCases=new Set(['F07-matched-zero']);
for(const {category,suffix,expected:result} of [...mathematicalControls,...technicalControls]){
 const id=category+suffix;
 if(result.value!==undefined)substantiveValues[id]=result.value;
 else if(result.zero)zeroCases.add(id);
 else substantiveHeld[id]=[result.reason,result.recognized];
}
const expected=[...Object.keys(lastValues),...Object.keys(held),...Object.keys(substantiveValues),
 ...Object.keys(substantiveHeld),...[...zeroCases].filter(id=>!Object.hasOwn(held,id)),
 'A06-same-evidence-curves','A06-split-evidence-curves'];
function selected(requested){
 assert(typeof requested==='string'&&/^[A-F](?:[0-9]{2}(?:-[a-z0-9-]+)?)?$/.test(requested),'invalid-acceptance-selection');
 if(Object.hasOwn(versionedCases,requested))return [requested];
 return expected.filter(id=>id===requested||requested.length===1&&id.startsWith(requested)).sort();
}
const checked='SUPPORTED-FICTIONAL-PORTFOLIO';
const noStanding=(x,name)=>{
 assert.equal(x.posting,false,name);
 for(const field of ['officialPoints','valuation_authority','allocation_authority','booking_authority','publication_authority']){
  assert.equal(x[field],null,name+' '+field);
 }
};
const amounts=r=>r.quotes.map(q=>[q.operation,q.successor,q.delta]);

function verify(observed,requested){
 assert.deepEqual(observed.map(x=>x.case).sort(),selected(requested));
 const map=Object.fromEntries(observed.map(({case:id,result})=>[id,result]));
 for(const {case:id,result:r} of observed){
  noStanding(r,id);
  if(Object.hasOwn(lastValues,id)||Object.hasOwn(substantiveValues,id)){
   assert.equal(r.status,checked,id+' '+r.reason);
   assert.equal(r.category,id.slice(0,3));
   assert.equal(r.selected_policy,Object.hasOwn(lastValues,id)?CATEGORY_ADDITIVE:SUBSTANTIVE_ADDITIVE,id);
   assert.equal(r.quotes.at(-1).successor,lastValues[id]??substantiveValues[id],id);
   assert(r.recognized&&r.source_complete&&!r.unpriced,id);
   for(const q of r.quotes)noStanding(q,id);
   if(id.endsWith('-authenticated-lifecycle')){
    const value=substantiveValues[id];
    assert.deepEqual(amounts(r),[
     ['establish',value,value],['restatement',value,'0/1'],['restatement',value,'0/1'],
     ['withdraw','0/1','-'+value],['reaffirm',value,value],
    ]);
    assert.deepEqual(r.support.map(x=>x.effectAudit.find(y=>y.state==='supported')?.supports.length??0),[1,2,1,0,1]);
   }
  }else if(Object.hasOwn(held,id)||Object.hasOwn(substantiveHeld,id)||zeroCases.has(id)){
   const [reason,recognized]=held[id]??substantiveHeld[id]??['establish-requires-exact-first-positive-eligible-cut',true];
   assert.equal(r.status,'HOLD',id);
   assert(r.reason.includes(reason),id+' '+r.reason);
   assert.equal(r.recognized,recognized,id);
   assert.equal(r.unpriced,true,id);
   assert.deepEqual(r.quotes,[],id);
   if(zeroCases.has(id))assert.equal(r.verified_zero_additional_benefit,true,id);
  }
 }
 const p=map.A03;
 if(requested==='A'){
 assert.deepEqual(amounts(p),[
  ['establish','5/3','5/3'],['grow','10/3','5/3'],['restatement','10/3','0/1'],
  ['correction','5/3','-5/3'],['reaffirm','10/3','5/3'],['withdraw','0/1','-10/3'],
 ]);
 assert.deepEqual(p.quotes.map(q=>[q.supported_atoms.length,q.added_atoms.length,q.removed_atoms.length,q.atoms.length]),
  [[1,1,0,1],[2,1,0,2],[2,0,0,2],[1,0,1,2],[2,1,0,2],[0,0,2,2]]);
 assert.equal(p.quotes[3].removed_atoms[0],p.quotes[4].added_atoms[0]);
 assert(p.quotes.slice(1).every((q,i)=>q.prior_quote_id===p.quotes[i].quote_id&&q.before_state===p.quotes[i].after_state));
 const alternate=map.A10.support;
 assert.equal(alternate.at(-1).effectAudit.length,1);
 assert.equal(alternate.at(-1).effectAudit[0].supports.length,2);
 assert.deepEqual(alternate.at(-1).effectAudit.map(a=>a.id),p.quotes[0].supported_atoms);
 assert.equal(alternate[0].effectAudit[0].id,alternate[1].effectAudit[0].id);
 assert.deepEqual(map['A07-split-bound'].quotes.map(q=>[q.exact_measured_before,q.exact_measured_after,q.delta]),
  [['73','70','5/1'],['70','64','10/1']]);
 for(const id of ['A06-same-evidence-curves','A06-split-evidence-curves']){
  const r=map[id];
  assert.equal(r.status,'PRIVATE-NONPOSTING-POLICY-SIMULATION',r.reason);
  assert.deepEqual(r.policies.map(c=>[c.policy,c.quotes.at(-1).successor]),
   [[CATEGORY_ADDITIVE,'10/3'],[CATEGORY_NONLINEAR,'5/1']]);
  assert.equal(r.filing_band_challenger.same_supported_atoms,2);
  assert.equal(r.filing_band_challenger.one_filing.minor,'50');
  assert.equal(r.filing_band_challenger.one_filing_per_atom.minor,'100');
 }
 assert.deepEqual(map['A06-split-evidence-curves'].policies.map(c=>c.quotes.map(q=>q.delta)),
  [['5/3','5/3'],['5/3','10/3']]);
 const fresh=map['A06-new-origin-pair'];
 assert.deepEqual(amounts(fresh),[
  ['establish','5/3','5/3'],['grow','10/3','5/3'],['restatement','10/3','0/1'],
  ['correction','5/3','-5/3'],['reaffirm','10/3','5/3'],
 ]);
 assert.equal(fresh.quotes[3].removed_atoms[0],fresh.quotes[4].added_atoms[0]);
 assert.equal(fresh.support[3].effectAudit.find(x=>x.state==='supported').supports.length,2);
 assert.equal(map['A06-full-enrolled-range'].quotes[0].supported_atoms.length,13);
 assert.equal(map.A11.quotes[0].atoms.length,1);
 }
 if(requested==='D')assert.equal(map['D01-disjoint-obligation'].quotes[0].supported_atoms.length,2);
 if(requested==='E')assert.deepEqual(map.E05.quotes.map(q=>[q.exact_measured_before,q.exact_measured_after]),[['1','0']]);
 if(requested==='F'){
  assert.deepEqual(map.F07.quotes.map(q=>[q.exact_measured_before,q.exact_measured_after]),[['10','4']]);
  assert.deepEqual(map['F07-matched-zero'].reviewed_cuts.map(c=>[c.before,c.after,c.orientedDelta]),[['10','10','0']]);
 }
 return {
  profile:'lts.fictional-category-qualification/2',family:requested,status:'PASS',posting:false,
  scope:'current isolated scoring and support only; accounting and native reads require separate authority and verification',
  reference:{v5Archive:CATEGORY_V5_ARCHIVE_SHA,v5CategoryRegister:CATEGORY_V5_REGISTER_SHA},
  outcomes:observed.map(({case:id,result:r})=>({case:id,status:r.status,reason:r.reason??null,
   recognized:r.recognized??null,verifiedZero:r.verified_zero_additional_benefit===true,finalValue:r.quotes?.at(-1)?.successor??null})),
  exactPortfolios:Object.fromEntries(['A03','A06-new-origin-pair','A06-full-enrolled-range','B03','E05','F07']
   .filter(id=>Object.hasOwn(map,id)).map(id=>[id,map[id]])),
 };
}

const [mode,requested]=process.argv.slice(2);
if(mode==='prepare'){
 const cases=categoryPlan(requested);
 assert.deepEqual(cases.map(x=>x.case).sort(),selected(requested));
 assert(cases.length>0&&cases.length<=80,'unknown-or-unbounded-category-case');
 console.log(JSON.stringify(cases));
}else if(mode==='verify'){
 console.log(JSON.stringify(verify(JSON.parse(readFileSync(0)),requested)));
}else throw Error('unsupported-category-acceptance-stage');
