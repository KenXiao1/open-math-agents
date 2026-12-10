import assert from 'node:assert/strict';
import test from 'node:test';
import {datum} from './assays.mjs';
import {CATEGORY_CONTRACTS} from './category-contracts.mjs';
import {admit} from './evidence.mjs';
import {createFixture} from './fixtures.mjs';
import {mathematicalCases, mathematicalControls} from './mathematical-fixtures.mjs';
import {categoryProposal} from './proposed-policy.mjs';

function build(category, suffix = '', change = () => {}) {
 const [domain,facts] = mathematicalCases[category]?.() ?? [{},[]];
 const x = {input:{category,scope:'fictional:rc:math-check-'+category.toLowerCase()+suffix,
  subject:'fixture:mathematical-component-test',assay:CATEGORY_CONTRACTS[category].assay,domain},
  steps:[{operation:'establish',newRoutes:[{label:'first-checked-route',facts}]}],
  policy:[],weights:null};
 change(x);
 return x;
}

function prepared(config, withPolicy) {
 if (withPolicy) config.policy = [categoryProposal(config.input)];
 const {signed,installed} = createFixture(config);
 return admit(signed,installed);
}

test('each mathematical assay authenticates exact evidence and derives the prespecified quantities', () => {
 for (const category of Object.keys(mathematicalCases)) {
  const x = build(category);
  const a = prepared(x,true);
  assert.equal(a.approved.length,1,category);
  const quantities = a.approved[0].reserved.map(z=>z.quantity).sort();
  assert.deepEqual(quantities,category === 'A11' ? ['0','1'] : ['1'],category);
 }
 for (const {category,suffix,expected,change} of mathematicalControls) {
  const x = build(category,suffix,change);
  const name = category+suffix;
  if (expected.reason) {
   assert.throws(()=>prepared(x,false),{message:expected.reason},name);
   continue;
  }
  const a = prepared(x,true);
  assert.equal(a.approved.length,x.steps.length,name);
  const recognized = a.approved.at(-1).reserved;
  assert.ok(recognized.length>0,name);
  if (expected.zero) assert.ok(recognized.every(z=>z.quantity==='0'),name);
 }
});

test('same finite capability survives route, category, provenance, scope and formatting changes', () => {
 const extension = build('A11').input;
 const other = {category:'A06',assay:'registered-squares/v1',subject:extension.subject,domain:{minimum:125,max:160}};
 const independentlyKnown = datum(extension,'125',[5,10]);
 assert.equal(independentlyKnown.quantity,'0');
 assert.equal(independentlyKnown.id,datum(other,'125',[11,2]).id);
 assert.equal(datum(extension,'137',[4,11]).id,datum(other,'137',[11,4]).id);
 assert.notEqual(datum(extension,'137',[4,11]).id,datum(other,'145',[12,1]).id);
 const library = build('C03');
 const formalProof = build('C04');
 const libraryFacts = library.steps[0].newRoutes[0].facts[0];
 const formalFacts = formalProof.steps[0].newRoutes[0].facts[0];
 assert.notEqual(libraryFacts[1].steps[0].ref,formalFacts[1].steps[0].ref);
 assert.equal(datum(library.input,...libraryFacts).id,datum(formalProof.input,...formalFacts).id);
 assert.notEqual(datum(library.input,...libraryFacts).id,
  datum({...formalProof.input,subject:'fixture:separate-problem'},...formalFacts).id);
});

test('research frontier must precede original receipt and joint assembly requires integrator evidence', () => {
 const research = build('C01','-after-receipt',x=>{x.steps[0].newRoutes[0].lo='2';});
 assert.throws(()=>prepared(research,false),{message:'research-frontier-not-before-original-receipt'});
 const positiveAssembly = mathematicalControls.find(x=>x.category==='B06'&&x.suffix==='-irreducible-joint-output');
 const wrongRole = build('B06','-wrong-role',x=>{
  positiveAssembly.change(x);
  x.steps[0].newRoutes[0].role='author';
 });
 assert.throws(()=>prepared(wrongRole,false),{message:'missing-exact-integrator-role'});
});

test('partial consumer overlaps retain a common economic reservation across research frames', () => {
 const broad = build('C03');
 const narrow = build('C04');
 const task = narrow.input.domain.tasks[0];
 const [, witness] = narrow.steps[0].newRoutes[0].facts[0];
 // Narrowing the independently enrolled scope keeps the same target task
 // reservation. The exact recognized outputs keep distinct evidence IDs.
 task.domain = task.domain.filter(n=>n!==6);
 task.goal = {power:2,modulus:2,residue:0};
 witness.steps[0].rows = witness.steps[0].rows.filter(([n])=>n!==6);
 const a = datum(broad.input,...broad.steps[0].newRoutes[0].facts[0]);
 const b = datum(narrow.input,task.id,witness);
 assert.notEqual(a.id,b.id);
 assert.equal(a.reservation,b.reservation);
});
