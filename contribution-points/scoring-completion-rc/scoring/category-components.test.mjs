import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {datum,validateDomain} from './assays.mjs';
import {categoryPlan} from './category-fixtures.mjs';
import {admit} from './evidence.mjs';
import {mathematicalControls} from './mathematical-fixtures.mjs';
import {technicalControls} from './technical-fixtures.mjs';
import {installFictionalTrust} from './wire.mjs';

// On any Node 22+ host this stops at preparation. The isolated supervisor
// exclusively runs frozen support and consumes its process-local snapshots.
test('current signed inputs reach exactly the expected preparation disposition',()=>{
 const refusingInputs=new Map([
  ['A01-incomplete-root','root-proof'],['A01-changed-context','checked-context'],['A02-changed-environment','registered-execution'],
  ['A07-false-bound','stronger-bound'],['A08-divisible-witness','counterexample'],['A09-non-equivalence','non-equivalent'],
  ['B02-unsound-reduction','sufficient-reduction'],['B03-applicability-only','observed-adoption'],
  ['B03-changed-task-result','same-task-outcome'],['B06-missing-coalition','coalition-counterfactuals'],
  ['D01-renamed-overlap','overlapping-enrolled-finite-obligations'],['D01-missing-domain-member','wrong-exhaustive'],
  ['D01-partial-overlap','overlapping-enrolled-finite-obligations'],
  ['D07-no-semantic-repair','restored-fidelity'],['E06-changed-consumer','not-observed-use'],['F03-collateral-change','preserved-functional-repair'],
  ['A06-incomplete-population','incomplete-independent-population'],
 ]);
 for(const {category,suffix,expected} of [...mathematicalControls,...technicalControls]){
  if(expected.reason)refusingInputs.set(category+suffix,expected.reason);
 }
 const plan=categoryPlan();
 assert.equal(new Set(plan.map(z=>z.case)).size,plan.length);
 for(const {case:id,config} of plan){
  const trust=installFictionalTrust(config.public,()=>config.current);
  assert.equal(trust.id,config.expected_installation,id);
  const refusal=refusingInputs.get(id);
  if(refusal)assert.throws(()=>admit(config.signed,trust),new RegExp(refusal),id);
  else assert.equal(admit(config.signed,trust).approved.length,config.signed.stages.length,id);
 }
 assert.equal(plan.filter(z=>/^[A-F][0-9]{2}$/.test(z.case)).length,52);
});

test('canonical obligations refuse renamed and partially overlapping tables',()=>{
 const domain={tasks:[{id:'fixture:first',domain:[3,4,8]},{id:'fixture:second',domain:[8,3,4]}]};
 assert.throws(()=>validateDomain('finite-assurance/v1',domain),/overlapping-enrolled/);
 domain.tasks[1].domain=[8,9];
 assert.throws(()=>validateDomain('finite-assurance/v1',domain),/overlapping-enrolled/);
 domain.tasks[1].domain=[9,10];
 assert.doesNotThrow(()=>validateDomain('finite-assurance/v1',domain));
});

test('same mathematical subject is invariant to exact category and frame labels',()=>{
 const frame={category:'A03',id:'a'.repeat(64),subject:'fixture:same-subject',assay:'registered-squares/v1',
  domain:{minimum:100,max:166}};
 const other={...frame,category:'A06',id:'b'.repeat(64)};
 const first=datum(frame,'125',[2,11]);
 assert.equal(first.id,datum(other,'125',[5,10]).id);
 assert.notEqual(first.id,datum(other,'137',[4,11]).id);
 assert.notEqual(first.id,datum({...other,subject:'fixture:distinct-subject'},'125',[5,10]).id);
});
