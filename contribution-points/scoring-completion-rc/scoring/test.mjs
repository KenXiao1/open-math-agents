/** Actual isolated multi-process A/G assertions. Fixtures never contain expected amounts. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateDemo} from './fixtures.mjs';

import {extensionPlan,packageFor as local,successorPlan} from './more-controls.mjs';
const supported='SUPPORTED-FICTIONAL-PORTFOLIO';
if(process.argv[2]==='prepare'){
 const plan=[
  {case:'actual-live-progression',config:local(generateDemo()),mode:'portfolio'},
  {case:'new-derived-population',config:local(generateDemo({witnesses:[[29,2,5],[41,4,5],[61,5,6]],alternatives:[[29,5,2],[41,5,4]]})),mode:'portfolio'},
  {case:'same-evidence-two-rules',config:local(generateDemo()),mode:'simulate'},
  ...extensionPlan(),
  ...successorPlan(),
 ];
 console.log(JSON.stringify(plan));
}else{
 const observed=JSON.parse(readFileSync(0));const results=Object.fromEntries(observed.map(({case:k,result})=>[k,result]));
 const a=results['actual-live-progression']; const r=results['new-derived-population']; const b=results['same-evidence-two-rules'];
 assert.equal(a.status,supported,a.reason);
 assert.equal(a.posting,false);assert.equal(a.officialPoints,null);assert.equal(a.receipt_authority,null);
 assert.deepEqual(a.quotes.slice(0,6).map(q=>[q.operation,q.baseline,q.successor,q.delta]),[
 ['establish','0/1','7/3','7/3'],['grow','7/3','7/1','14/3'],['restatement','7/1','7/1','0/1'],
 ['correction','7/1','7/3','-14/3'],['reaffirm','7/3','7/1','14/3'],['restatement','7/1','7/1','0/1']]);
 assert.equal(a.quotes[1].added_atoms.length,1);
 assert.equal(a.quotes[3].removed_atoms.length,1);
 assert.equal(a.quotes[4].added_atoms[0],a.quotes[3].removed_atoms[0]);
 assert.deepEqual(a.quotes.slice(1,6).map(q=>q.atoms.length),[2,2,2,2,2]);
 assert.ok(a.quotes.every(q=>q.frozen_entry==='lts.fictional-numerical-rule/2'));
 assert.ok(a.quotes.every(q=>q.factual_role_evidence&&q.valuation_authority===null));
 assert.ok(a.quotes.slice(1).every((q,j)=>q.before_state===a.quotes[j].after_state&&q.prior_quote_id===a.quotes[j].quote_id));
 assert.equal(r.status,supported,r.reason);
 assert.deepEqual(r.quotes.slice(0,2).map(q=>q.successor),['7/3','7/1']);
 assert.notEqual(a.quotes[1].atoms[0],r.quotes[1].atoms[0]);assert.notEqual(a.quotes[1].quote_id,r.quotes[1].quote_id);
 assert.equal(b.status,'PRIVATE-NONPOSTING-POLICY-SIMULATION',b.reason);
 assert.deepEqual(b.policies.map(v=>[v.policy,v.quotes[1].successor]),[['nonlinear-challenger-v1','7/1'],['linear-baseline-v1','14/3']]);
 assert.notEqual(b.policies[0].quotes[1].policy_id,b.policies[1].quotes[1].policy_id);
 assert.equal(b.historical,false);assert.equal(b.officialPoints,null);
 const yes=(name)=>{const a=results[name];assert.equal(a.status,supported,name+': '+a.reason);return a;};
 const no=(name,reason,prior=false)=>{const a=results[name];assert.equal(a.status,'HOLD',name);assert.match(a.reason,reason,name);
  assert.equal(a.quotes.length,0,name);if(prior)assert(a.recognized&&a.unpriced,name);};
 const tail=yes('independently-approved-exception').quotes.at(-1);
 assert.deepEqual([tail.successor,tail.delta,tail.added_atoms.length],['28/3','7/3',1]);
 no('exception-lacks-tail-approval',/exception-not-independently-approved/,true);
 no('exception-no-compatible-policy-tail',/outside-supported-anchor-envelope/,true);
 const withdrawn=yes('all-exact-support-withdrawn').quotes.at(-1);
 assert.deepEqual([withdrawn.operation,withdrawn.successor,withdrawn.delta,withdrawn.atoms.length,withdrawn.supported_atoms.length],['withdraw','0/1','-7/1',2,0]);
 no('incomplete-signed-source-population',/incomplete-independent-population/);
 no('omitted-among-complete-roster',/incomplete-independent-population/);
 no('checker-purpose-separation',/missing-exact-checker/);
 no('prior-valid-signature-not-current-check',/unverified-checker/);
 no('stale-signed-head-cannot-reauthorize',/stale-or-conflicting-current/);
 no('verified-unpriced-without-rule',/no-authorized-ordinary-proposed-rule/,true);
 no('invalidation-cannot-revive-same-attempt',/invalidated attempt requires a new exact checked route/);
 no('unresolved-required-dependency-fragment',/incomplete-or-unresolved-exact-support-cut/);
 no('interval-crosses-proposed-policy-effective-time',/original-receipt-interval-not-entirely/,true);
 no('late-new-effect-holds-for-historical-reconstruction',/earlier-or-ambiguous-original-receipt/,true);
 no('nonmathematical-signed-witness-refused',/wrong-exact-squared-sum/);
 no('artifact-not-actually-consumed',/unbound-exact-artifact-or-guard/);
 const repl=yes('corrected-set-same-total-distinct-atoms').quotes.at(-1);
 assert.equal(repl.delta,'0/1');assert.equal(repl.added_atoms.length,1);assert.equal(repl.removed_atoms.length,1);
 const single=yes('singly-combined-filing-same-typed-endpoint').quotes.at(-1);
 assert.equal(single.successor,a.quotes[1].successor);assert.deepEqual(single.supported_atoms,a.quotes[1].supported_atoms);
 const batch=yes('same-original-receipt-different-real-members').quotes.at(-1);
 assert.deepEqual([batch.successor,batch.supported_atoms.length],['7/1',2]);
 assert.equal(new Set(batch.effect_assets.flatMap(z=>z.supportEvidence.map(s=>s.receipt))).size,1);
 assert.equal(new Set(batch.effect_assets.flatMap(z=>z.supportEvidence.map(s=>s.member))).size,2);
 no('same-member-different-artifact-must-have-new-receipt',/materially-changed-member-requires-distinct/);
 const retry=yes('exact-version-new-attempt-remains-alternative-support').quotes.at(-1);
 assert.equal(retry.delta,'0/1');assert.equal(retry.effect_assets[0].supportEvidence.length,2);
 assert.equal(new Set(retry.effect_assets[0].supportEvidence.map(r=>r.receipt)).size,1);
 no('registered-scope-family-foreign-policy-refused',/incompatible-independent-proposed-rule/,true);
 const families={'transfer':'transfer-reuse','negative':'negative-correction','assurance':'assurance',
  'service':'programme-service','efficiency':'efficiency'};
 for(const [k,family] of Object.entries(families)){
  const q=yes('fresh-'+k+'-positive').quotes[0];
  assert.equal(q.semantic_family,family);
  assert.equal(q.successor,k==='efficiency'?'70/3':'7/3');
  assert.equal(q.exact_measured_after,k==='efficiency'?'4':'1');
  no('fresh-'+k+'-negative',/unsupported-typed-witness/);
  const updated=yes('additive-'+k).quotes[0];
  assert.equal(updated.semantic_family,family);
  assert.equal(updated.successor,k==='efficiency'?'28/3':'7/3');
 }
 const one=yes('additive-single').quotes;
 const smallCombined=yes('independent-small-sums-combined').quotes;
 const smallSplit=yes('independent-small-sums-split').quotes;
 assert.deepEqual(smallCombined.map(q=>q.successor),['14/3']);
 assert.deepEqual(smallSplit.map(q=>[q.successor,q.added_atoms.length]),[['7/3',1],['14/3',1]]);
 assert.equal(smallSplit[1].effect_assets.find(a=>a.label==='5').supportEvidence.length,2);
 no('independent-small-sums-invalid',/wrong-exact-squared-sum/);
 const split=yes('additive-split').quotes;
 const permuted=yes('additive-permuted').quotes;
 assert.deepEqual(one.map(q=>q.delta),['28/3']);
 for(const quotes of [split,permuted]){
  assert.deepEqual(quotes.map(q=>q.delta),['7/3','7/1']);
  assert.deepEqual(quotes.at(-1).supported_atoms,one[0].supported_atoms);
  assert.equal(quotes.at(-1).policy_id,one[0].policy_id);
 }
 assert.notEqual(split[0].added_atoms[0],permuted[0].added_atoms[0]);
 const simulation=results['additive-full-simulation'];
 assert.equal(simulation.status,'PRIVATE-NONPOSTING-POLICY-SIMULATION');
 assert.deepEqual(simulation.policies.map(v=>[v.policy,v.quotes[0].successor]),[
  ['nonlinear-challenger-v1','35/1'],['linear-baseline-v1','35/3'],['additive-marginal-v2','35/3']]);
 assert.equal(simulation.filing_band_challenger.same_supported_atoms,5);
 assert.equal(simulation.filing_band_challenger.one_filing.minor,'300');
 assert.equal(simulation.filing_band_challenger.one_filing_per_atom.minor,'250');
 no('additive-wrong-reference-contract',/incompatible-additive-reference-contract/,true);
 no('additive-verified-incumbent-tie',/establish-requires-exact-first-positive-eligible-cut/,true);
 const [tie]=results['additive-verified-incumbent-tie'].reviewed_cuts;
 assert.deepEqual([tie.comparison,tie.before,tie.after,tie.orientedDelta],['no-measured-change','8','8','0']);
 const neutral=yes('additive-neutral-then-first-improvement');
 assert.deepEqual(neutral.reviewed_cuts.map(c=>[c.revision,c.before,c.after]),[['1','8','8'],['2','8','8']]);
 assert.deepEqual(neutral.quotes.map(q=>[q.revision,q.operation,q.baseline,q.successor]),[
  ['3','establish','0/1','28/3'],['4','restatement','28/3','28/3']]);
 const [established,next]=neutral.quotes;
 assert.equal(established.prior_quote_id,null);
 assert.equal(established.before_state,established.reconstruction_baseline_state);
 assert.notEqual(established.before_state,established.measured_before_state);
 assert.equal(established.signed_operation,'grow');
 assert.equal(established.evidence_predecessor,neutral.reviewed_cuts.at(-1).cut);
 assert.equal(next.before_state,established.after_state);
 assert.equal(next.prior_quote_id,established.quote_id);
 assert.equal(established.supported_atoms.length,1);
 no('additive-neutral-then-early-receipt-hold',/earlier-or-ambiguous-original-receipt/,true);
 for(const operation of ['correction','withdrawal']){
  const q=yes('additive-efficiency-'+operation).quotes;
  assert.deepEqual(q.map(x=>x.delta),['28/3','0/1','-28/3','28/3']);
  assert.equal(q[2].operation,operation==='withdrawal'?'withdraw':operation);
  assert.equal(q[3].operation,'reaffirm');
  assert.deepEqual(q.map(x=>[x.exact_measured_before,x.exact_measured_after]),[['8','4'],['4','4'],['4','8'],['8','4']]);
  assert.match(q[2].direct_transition,/^[a-f0-9]{64}$/);
  assert.notEqual(q[2].direct_transition,q[2].transition);
  assert.equal(q[2].after_state,q[3].before_state);
  assert.equal(q[3].booking_authority,null);
  assert.deepEqual(q[0].added_atoms,q[3].added_atoms);
  assert.deepEqual(q[2].supported_atoms,[]);
  assert.deepEqual(q[2].added_atoms,[]);
  assert.deepEqual(q[2].removed_atoms,q[0].supported_atoms);
  assert.deepEqual(q[2].atoms,q[0].atoms);
  assert.equal(q[2].atoms.length,2);
  assert.deepEqual(q[3].supported_atoms,q[0].supported_atoms);
 }
 console.log(JSON.stringify({profile:'lts.private-scoring-checklist/1',result:'PASS',checkFamilies:observed.map(x=>x.case),
  outcomes:Object.fromEntries(observed.map(({case:k,result})=>[k,{status:result.status,reason:result.reason??null,
   quotes:result.quotes?.length??null,last:result.quotes?.at(-1)?.successor??null,
   exactFractionalPolicyAlternative:result.status==='PRIVATE-NONPOSTING-POLICY-SIMULATION'}]))}));
}
