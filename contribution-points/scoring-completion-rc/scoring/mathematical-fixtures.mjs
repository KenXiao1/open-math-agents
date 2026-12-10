/** Closed fictional observations. Expected amounts in controls are prespecified. */
import {hash} from './wire.mjs';

const modular = (modulus, residue = 0, power = 1) => ({power, modulus, residue});
const common = {
 domain: [1, 2, 4, 6, 8, 12, 16], environment: 'fixture:finite-research-abi',
 consumer: 'fixture:registered-mathematical-consumer',
};
const fixed = (task, witness) => [{task}, [['fixed-obligation', witness]]];
const registration = ({environment, domain, premise, claim, goal, consumer}) =>
 hash('finite-prerequisite-consumer', {environment, domain, premise, claim, goal, consumer});
const sourceRef = src => hash('registered-finite-research-source', src);

function a04() {
 const task = {...common, domain: [0, 1, 2, 3, 4, 5, 6, 7],
  premise: modular(2), claim: modular(2, 0, 2), goal: modular(2, 0, 2), before: null};
 return fixed(task, {registration: registration(task), consumer: task.consumer,
  checked: [[0,true,true,true],[1,false,false,false],[2,true,true,true],[3,false,false,false],
   [4,true,true,true],[5,false,false,false],[6,true,true,true],[7,false,false,false]],
  delivered: [[0,true],[1,false],[2,true],[3,false],[4,true],[5,false],[6,true],[7,false]],
 });
}
function a05() {
 const task = {...common, premise: modular(4), claim: modular(2), goal: modular(2, 0, 2), before: null};
 return fixed(task, {registration: registration(task), consumer: task.consumer,
  checked: [[1,false,false,false],[2,false,true,true],[4,true,true,true],[6,false,true,true],
   [8,true,true,true],[12,true,true,true],[16,true,true,true]],
  delivered: [[4,true],[8,true],[12,true],[16,true]],
 });
}
function a11() {
 return [{prior: [[125,[2,11]]], extension: [125,137,145]}, [['125',[5,10]],['137',[4,11]]]];
}
function b01() {
 const task = {...common, domain: [1,2,3,6], original: modular(3), before: null};
 return fixed(task, {encoding: modular(3), consumer: task.consumer,
  executed: [[1,false],[2,false],[3,true],[6,true]]});
}
function b04() {
 const task = {...common, premise: modular(8), goal: modular(2),
  obligations: [{premise: modular(8), claim: modular(4), available: true},
   {premise: modular(4), claim: modular(2), available: false}],
  paths: [[0,1]], priorDiagnoses: []};
 return fixed(task, {blocker: 1, missing: [[1]], consumer: task.consumer});
}
function b05() {
 const task = {...common, domain: [1,2,3,4,5,6], target: modular(4), budget: 3};
 return fixed(task, {guard: modular(2), callsBefore: [1,2,3], callsAfter: [2,4,6],
  before: [[1,false],[2,false],[3,false],[4,null],[5,null],[6,null]],
  after: [[1,false],[2,false],[3,false],[4,true],[5,false],[6,false]]});
}
function source(task, kind, input, output, options = {}) {
 return {kind, locator: 'fixture:independently-enrolled-' + kind, release: 'fixture:source-release-7',
  availableAt: '1', environment: task.environment, domain: task.domain, input, output, ...options};
}
function transfer(category) {
 const task = {...common, id: 'fixture:checked-math-target', premise: modular(4), goal: modular(2),
  cutoff: '2', sources: [], prior: []};
 let scale = 1;
 let trace = [[1,1,false,false],[2,2,false,true],[4,4,true,true],[6,6,false,true],
  [8,8,true,true],[12,12,true,true],[16,16,true,true]];
 let executed = [[4,true],[8,true],[12,true],[16,true]];
 switch (category) {
 case 'B07':
  task.sources.push(source(task, 'interface', modular(4), modular(2), {
   environment: 'fixture:independent-original-interface-abi',
  }));
  break;
 case 'C01':
  task.sources.push(source(task, 'prior-solution', modular(4), modular(2)));
  break;
 case 'C02':
 case 'C08':
  task.premise = modular(8);
  task.sources.push(source(task, category === 'C02' ? 'published-theorem' : 'related-result', modular(4), modular(2)));
  executed = [[8,true],[16,true]];
  break;
 case 'C03':
  task.sources.push(source(task, 'mathlib-lemma', modular(4), modular(2)));
  break;
 case 'C04':
  task.sources.push(source(task, 'formal-proof', modular(4), modular(2)));
  break;
 case 'C05':
  task.sources.push(source(task, 'paper-technique', modular(8), modular(4), {domain: [2,4,8,12,16,24,32]}));
  scale = 2;
  trace = [[1,2,false,false],[2,4,false,true],[4,8,true,true],[6,12,false,true],
   [8,16,true,true],[12,24,true,true],[16,32,true,true]];
  break;
 case 'C07': {
  task.premise = modular(8);
  const a = source(task, 'prior-component', modular(8), modular(4), {locator: 'fixture:handoff-component-one'});
  const b = source(task, 'prior-component', modular(4), modular(2), {locator: 'fixture:handoff-component-two'});
  task.sources.push(a,b);
  return [{tasks:[task]}, [[task.id,{environment:task.environment, consumer:task.consumer, executed:[[8,true],[16,true]],
   steps:[{ref:sourceRef(a),scale,rows:[[1,1,false,false],[2,2,false,false],[4,4,false,true],[6,6,false,false],
    [8,8,true,true],[12,12,false,true],[16,16,true,true]]},{ref:sourceRef(b),scale,rows:trace}]}]]];
 }
 default: throw new Error('unknown-mathematical-fixture');
 }
 return [{tasks:[task]}, [[task.id,{environment:task.environment,consumer:task.consumer,executed,
  steps:[{ref:sourceRef(task.sources[0]),scale,rows:trace}]}]]];
}

function construction() {
 const task = {...common, domain:[6,7,9,13,16], divisor:3,
  prior:{decisions:[[6,true],[7,false],[9,true],[13,false],[16,false]],quotients:null}};
 return fixed(task, {consumer:task.consumer,division:[[6,2,0],[7,2,1],[9,3,0],[13,4,1],[16,5,1]],
  quotients:[[6,2],[7,null],[9,3],[13,null],[16,null]]});
}
function assembly() {
 const task = {environment:common.environment,consumer:common.consumer,
  inputs:{left:[1,4,6],right:[3,7,9],minimumLeft:4,maximumRight:7,targetSum:11},
  before:{left:[4,6],right:[3,7],joint:[]}};
 return fixed(task, {consumer:task.consumer,coalitions:[
  {left:[],right:[],joint:[]},{left:[4,6],right:[],joint:[]},
  {left:[],right:[3,7],joint:[]},{left:[4,6],right:[3,7],joint:[]},
  {left:[],right:[],joint:[]},{left:[4,6],right:[],joint:[]},
  {left:[],right:[3,7],joint:[]},{left:[4,6],right:[3,7],joint:[[4,7]]},
 ]});
}
export const mathematicalCases = Object.freeze({
 A04:a04,A05:a05,A11:a11,B01:b01,B04:b04,B05:b05,B07:()=>transfer('B07'),
 C01:()=>transfer('C01'),C02:()=>transfer('C02'),C03:()=>transfer('C03'),
 C04:()=>transfer('C04'),C05:()=>transfer('C05'),C07:()=>transfer('C07'),C08:()=>transfer('C08'),
});

const fact = x => x.steps[0].newRoutes[0].facts[0][1];
const task = x => x.input.domain.task;
const reach = x => x.input.domain.tasks[0];
const typed = reason => ({reason:'unsupported-typed-witness:'+reason,recognized:false});
const zero = {zero:true,recognized:true};

function variant(category, suffix, expected, change) {
 return {category,suffix,expected,change};
}
function alternate(x, assay, make, role='author') {
 const [domain,facts] = make();
 x.input.assay = assay;
 x.input.domain = domain;
 Object.assign(x.steps[0].newRoutes[0],{facts,role});
}

function substituteMethod(x) {
 const source = reach(x).sources[0];
 source.locator = 'fixture:alternate-independently-enrolled-declaration';
 fact(x).steps[0].ref = sourceRef(source);
}
function knownPrior(x) {
 reach(x).prior = reach(x).sources.map(sourceRef);
}
function withdrawal(label) {
 return {label,set:{verification:'invalidated',reliance:'withdrawn',display:'withdrawn',
  decisionReason:'fixture:independently-observed-loss-of-support'}};
}
export function mathematicalLifecycle(x) {
 const original = x.steps[0].newRoutes[0];
 x.steps.push(
  {operation:'restatement',newRoutes:[{...structuredClone(original),label:'independently-equivalent-result',actor:'fixture:pio'}]},
  {operation:'restatement',newRoutes:[],changes:[withdrawal(original.label)]},
  {operation:'withdraw',newRoutes:[],changes:[withdrawal('independently-equivalent-result')]},
  {operation:'reaffirm',newRoutes:[{...structuredClone(original),label:'fresh-re-admitted-mathematics',actor:'fixture:quinn'}]},
 );
}

const researchCategories = ['B07','C01','C02','C03','C04','C05','C07','C08'];
export const mathematicalControls = [
 variant('A04','-missing-intermediate-cell',typed('unproved-intermediate-proposition-or-registered-dependency'),
  x=>fact(x).checked.splice(6,1)),
 variant('A04','-known-lemma',zero,x=>{task(x).before=modular(2);}),
 variant('A05','-other-registered-step',typed('unproved-intermediate-proposition-or-registered-dependency'),
  x=>{task(x).premise=modular(8);}),
 variant('A05','-equivalent-step-covered',zero,x=>{task(x).before=modular(2,0,2);}),
 variant('A11','-lost-old-domain',typed('incompatible-domain-extension'),x=>{x.input.domain.extension.shift();}),
 variant('A11','-prior-domain-only',zero,x=>{x.steps[0].newRoutes[0].facts.pop();}),
 variant('A11','-extension-lifecycle',{value:'10/3'},x=>{
  x.steps.push({operation:'grow',newRoutes:[{label:'partly-overlapping-extension',actor:'fixture:pio',
   facts:[['137',[11,4]],['145',[1,12]]]}]});
  x.steps.push({operation:'correction',newRoutes:[],changes:[withdrawal('partly-overlapping-extension')]});
  x.steps.push({operation:'reaffirm',newRoutes:[{label:'independently-reverified-extension',actor:'fixture:quinn',
   facts:[['145',[12,1]]]}]});
 }),
 variant('B01','-wrong-encoding',typed('missing-faithful-formal-statement-or-consumer'),x=>{fact(x).encoding=modular(6);}),
 variant('B01','-equivalent-existing-encoding',zero,x=>{task(x).before=modular(3,0,2);}),
 variant('B04','-independent-surviving-path',typed('no-verified-critical-open-obligation'),x=>{
  task(x).obligations.push({premise:modular(8),claim:modular(2),available:true});
  task(x).paths.push([2]);
  fact(x).missing.push([]);
 }),
 variant('B04','-prior-diagnosis',zero,x=>{task(x).priorDiagnoses.push(1);}),
 variant('B05','-unsound-prefilter',typed('strategy-changes-registered-goal'),x=>{fact(x).guard=modular(3);}),
 variant('B05','-already-within-budget',zero,x=>{
  task(x).budget=6;
  fact(x).callsBefore=[...task(x).domain];
  fact(x).before=structuredClone(fact(x).after);
 }),
 ...researchCategories.map(category=>variant(category,'-equivalent-prior-task',zero,knownPrior)),
 ...researchCategories.map(category=>variant(category,'-missing-captured-execution',
  typed('missing-compatible-source-consumer-or-execution'),x=>{fact(x).executed.pop();})),
 ...researchCategories.map(category=>variant(category,'-same-checked-task-lifecycle',{value:'4/3'},x=>{
  if(category!=='C07')substituteMethod(x);
  mathematicalLifecycle(x);
 })),
 variant('B07','-partial-portability',{value:'4/3'},x=>{
  const duplicate = structuredClone(reach(x));
  const result = structuredClone(fact(x));
  knownPrior(x);
  duplicate.id = 'fixture:second-consumer-task';
  duplicate.consumer = 'fixture:independent-second-consumer';
  duplicate.environment = 'fixture:third-portable-environment';
  result.consumer = duplicate.consumer;
  result.environment = duplicate.environment;
  x.input.domain.tasks.push(duplicate);
  x.steps[0].newRoutes[0].facts.push([duplicate.id,result]);
 }),
 variant('B07','-same-consumer-overlap',typed('overlapping-research-consumer-obligations'),x=>{
  const duplicate = structuredClone(reach(x));
  duplicate.id = 'fixture:renamed-consumer-task';
  x.input.domain.tasks.push(duplicate);
 }),
 variant('C01','-after-eligibility-cutoff',typed('incompatible-research-source-or-cutoff'),x=>{
  reach(x).sources[0].availableAt='3';
  fact(x).steps[0].ref=sourceRef(reach(x).sources[0]);
 }),
 variant('C02','-missing-required-hypothesis',typed('sources-do-not-establish-registered-target'),x=>{
  reach(x).premise=modular(2);
  fact(x).executed=[[2,true],[4,true],[6,true],[8,true],[12,true],[16,true]];
 }),
 variant('C03','-substituted-library-context',typed('unbound-source-version-or-invalid-transport'),x=>{
  reach(x).sources[0].environment='fixture:different-library-abi';
  fact(x).steps[0].ref=sourceRef(reach(x).sources[0]);
 }),
 variant('C04','-unbound-declaration',typed('unbound-source-version-or-invalid-transport'),
  x=>{fact(x).steps[0].ref='f'.repeat(64);}),
 variant('C05','-incorrect-transform',typed('unbound-source-version-or-invalid-transport'),x=>{fact(x).steps[0].scale=1;}),
 variant('C07','-composition-without-handoff',typed('sources-do-not-establish-registered-target'),x=>{
  fact(x).steps.reverse();
 }),
 variant('C07','-second-source-already-sufficient',zero,x=>{reach(x).prior=[sourceRef(reach(x).sources[1])];}),
 variant('C08','-no-distinct-related-result',typed('no-distinct-related-result-transport'),x=>{
  reach(x).premise=modular(4);
  fact(x).executed=[[4,true],[8,true],[12,true],[16,true]];
 }),
 variant('A10','-adopted-quotient-construction',{value:'5/3'},x=>{
  alternate(x,'finite-construction-capability/v2',construction,'method-demonstrator');
  mathematicalLifecycle(x);
 }),
 variant('A10','-construction-already-available',zero,x=>{
  alternate(x,'finite-construction-capability/v2',construction,'method-demonstrator');
  task(x).prior.quotients=structuredClone(fact(x).quotients);
 }),
 variant('A10','-no-valid-distinct-method',typed('no-independent-usable-construction-beyond-truth'),x=>{
  alternate(x,'finite-construction-capability/v2',construction,'method-demonstrator');
  fact(x).division[0]=[6,1,1];
 }),
 variant('B06','-irreducible-joint-output',{value:'5/3'},x=>{
  alternate(x,'finite-joint-assembly/v2',assembly,'integrator');
  mathematicalLifecycle(x);
 }),
 variant('B06','-joint-output-already-available',zero,x=>{
  alternate(x,'finite-joint-assembly/v2',assembly,'integrator');
  task(x).before.joint=[[4,7]];
 }),
 variant('B06','-missing-coalition-result',typed('incomplete-or-wrong-coalition-counterfactuals'),x=>{
  alternate(x,'finite-joint-assembly/v2',assembly,'integrator');
  fact(x).coalitions.pop();
 }),
];
