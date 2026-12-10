/** New signed fictional evidence for existing admission, support and valuation machinery. */
import {CATEGORY_CONTRACTS,categoryContract} from './category-contracts.mjs';
import {expectedBaseline} from './assays.mjs';
import {createFixture} from './fixtures.mjs';
import {mathematicalCases,mathematicalControls,mathematicalLifecycle} from './mathematical-fixtures.mjs';
import {packageFor} from './more-controls.mjs';
import {CATEGORY_ADDITIVE,CATEGORY_NONLINEAR,SUBSTANTIVE_ADDITIVE,categoryProposal} from './proposed-policy.mjs';
import {technicalCases,technicalControls} from './technical-fixtures.mjs';
import {versionedCases} from './versioned-cases.mjs';

const fixed=(obligation,w)=>[{obligation},[['fixed-obligation',w]]];
const squares=(facts)=>[{minimum:100,max:166},facts];
const actualUse=(label,consumer,input,output)=>[
 {tasks:[{id:'fixture:'+label,input,registeredConsumer:'fixture:'+consumer}]},
 [['fixture:'+label,{artifact:'fixture:portable-source-v2',consumer:'fixture:'+consumer,executed:input,output,used:true}]],
];
const negative=(label,modulus,domain,counterexample)=>[
 {tasks:[{id:'fixture:'+label,modulus,domain}]},[['fixture:'+label,counterexample]],
];
const mod=(modulus,residue)=>({modulus,residue});
const assurance={tasks:[{id:'fixture:parity-filed-table',domain:[21,24,27]}]};
const service={id:'fixture:guide-lookup',required:'fixture:canonical-proof-index',before:'fixture:lost-old-index',
 after:'fixture:canonical-proof-index',unaffectedBefore:['fixture:accepted-other-index'],unaffectedAfter:['fixture:accepted-other-index']};
const search={target:44,input:[2,5,7,11,14,18,24,31,37,44],originMethod:'linear'};
const cases={
 ...mathematicalCases,...technicalCases,
 A01:()=>fixed({domain:[2,4,7],modulus:5,allowed:[1,4],polarity:'prove'},[[2,4],[4,1],[7,4]]),
 A02:()=>fixed({domain:[2,8,11,12,14,20],priorMathematics:mod(3,2),environment:'fixture:finite-arithmetic-abi-v2',
  registeredConsumer:'fixture:known-lemma-regression-consumer'},
 {formula:mod(3,2),module:'fixture:formalized-congruence-lemma',environment:'fixture:finite-arithmetic-abi-v2',
  consumer:'fixture:known-lemma-regression-consumer',used:true,executed:[[2,true],[8,true],[11,true],[12,false],[14,true],[20,true]]}),
 A03:()=>squares([['125',[2,11]]]),
 A06:()=>squares([['137',[4,11]],['145',[1,12]]]),
 A07:()=>fixed({domain:[3,7,8],priorBound:73},{upperBound:64,rows:[[3,9],[7,49],[8,64]]}),
 A08:()=>negative('branch-modulo-seven',7,[14,21,24,28],24),
 A09:()=>fixed({domain:[1,6,13,18],left:mod(3,0),right:mod(6,0)},
  [[1,false],[6,true],[13,false],[18,true]]),
 A10:()=>squares([['125',[2,11]]]),
 B02:()=>fixed({domain:[1,4,6,8,12,16],premise:mod(4,0),goal:mod(2,0)},
  [[1,false,false],[4,true,true],[6,false,true],[8,true,true],[12,true,true],[16,true,true]]),
 B03:()=>fixed({domain:[7,8,12,14,18,19],target:mod(6,0),registeredPlan:'fixture:finite-sieve-v2',
  registeredConsumer:'fixture:checked-pair-registry'},
 {plan:'fixture:finite-sieve-v2',consumer:'fixture:checked-pair-registry',used:true,routed:[8,12,14,18],
  executed:[[7,false],[8,false],[12,true],[14,false],[18,true],[19,false]]}),
 B06:()=>fixed({left:[1,4,6],right:[3,7,9],minimumLeft:4,maximumRight:7,targetSum:11},[
  {left:[],right:[],joint:[]},{left:[4,6],right:[],joint:[]},
  {left:[],right:[3,7],joint:[]},{left:[4,6],right:[3,7],joint:[]},
  {left:[],right:[],joint:[]},{left:[4,6],right:[],joint:[]},
  {left:[],right:[3,7],joint:[]},{left:[4,6],right:[3,7],joint:[[4,7]]},
 ]),
 C06:()=>negative('linear-recurrence-precondition',9,[18,27,42,63],42),
 D01:()=>[structuredClone(assurance),[['fixture:parity-filed-table',[[21,false],[24,true],[27,false]]]]],
 D05:()=>fixed({domain:[1,4,6,9,12,15],intended:mod(3,0),filed:mod(6,0)},[9,15]),
 D07:()=>fixed({domain:[3,7,8,12,13],intended:mod(4,0),priorFormalization:mod(8,0)},
  {prior:[[3,false],[7,false],[8,true],[12,false],[13,false]],
   repaired:[[3,false],[7,false],[8,true],[12,true],[13,false]],formula:mod(4,0)}),
 E06:()=>actualUse('portable-integer-tool','another-registered-consumer',[6,11,13],[36,121,169]),
 F03:()=>[{tasks:[structuredClone(service)]},[[service.id,{before:service.before,after:service.after,
  unaffectedBefore:service.unaffectedBefore,unaffectedAfter:service.unaffectedAfter}]]],
 F06:()=>actualUse('parity-tool-in-math-tabulation','second-leaf-consumer',[0,8,15],[0,64,225]),
 F07:()=>[structuredClone(search),[['fixed-task','binary']]],
};

function base(category,suffix=''){
 const reference=CATEGORY_CONTRACTS[category];
 const [domain,facts]=cases[category]();
 const input={category,scope:'fictional:rc:completion-'+category.toLowerCase()+suffix,
  assay:reference.assay,subject:'fixture:completion-'+category.toLowerCase(),domain,baseline:expectedBaseline(reference.assay)};
 const steps=[{operation:'establish',newRoutes:[{label:'first-checked-route',facts,actor:'fixture:nia'}]}];
 if(category==='D03')steps[0].newRoutes[0].extraRoles=[['fixture:independent-checker','reviewer']];
 return {input,steps,weights:null,policy:[]};
}
const add=(operation,label,facts,actor='fixture:pio')=>({operation,newRoutes:[{label,facts,actor}]});
const remove=(operation,...labels)=>({operation,newRoutes:[],changes:labels.map(label=>({label,
 set:{verification:'invalidated',reliance:'withdrawn',display:'withdrawn',decisionReason:'fixture:verified-loss-of-support'}}))});
function standalone(category,change=()=>{},suffix='',mode='portfolio',expected=null){
 const x=base(category,suffix);
 change(x);
 if(categoryContract(x.input).priced&&x.policy.length===0&&!expected?.reason)x.policy=[categoryProposal(x.input,x.selector)];
 return {case:category+suffix,mode,selector:x.selector,config:packageFor(createFixture(x))};
}
function partialLifecycle(x){
 x.steps.push(
  add('grow','partly-overlapping-progress',[['125',[5,10]],['137',[4,11]]]),
  add('restatement','alternate-witness-with-no-new-claim',[['125',[11,2]]],'fixture:quinn'),
  remove('correction','partly-overlapping-progress'),
  add('reaffirm','independently-reverified-special-case',[['137',[11,4]]]),
  remove('withdraw','first-checked-route','alternate-witness-with-no-new-claim','independently-reverified-special-case'),
 );
}
function independentLifecycle(x){
 mathematicalLifecycle(x);
 if(x.input.category==='D03'){
  const author=x.steps[0].newRoutes[0].actor;
  for(const cut of x.steps.slice(1))for(const route of cut.newRoutes)route.actor=author;
 }
}
export function newOriginPair(x){
 x.input.domain={minimum:1,max:169};
 x.selector=SUBSTANTIVE_ADDITIVE;
 x.steps[0].newRoutes[0].facts=[['5',[1,2]]];
 x.steps.push(
  add('grow','independent-thirteen',[['13',[2,3]]]),
  add('restatement','alternate-five',[['5',[2,1]]],'fixture:quinn'),
  remove('correction','independent-thirteen'),
  add('reaffirm','independently-restored-thirteen',[['13',[3,2]]],'fixture:mai'),
 );
}
export function categoryPlan(requested){
 if(Object.hasOwn(versionedCases,requested)){
  const {category,subject,domain,coordinate,witness}=versionedCases[requested];
  return [standalone(category,x=>{
   Object.assign(x.input,{subject,domain});
   x.selector=SUBSTANTIVE_ADDITIVE;
   x.steps[0].newRoutes[0].facts=[[coordinate,witness]];
  },requested.slice(3))];
 }
 const include=id=>requested===undefined||requested===id||requested.length===1&&id.startsWith(requested);
 const make=(category,change,suffix='',mode,expected)=>include(category+suffix)?
  [standalone(category,change,suffix,mode,expected)]:[];
 return [
  ...Object.keys(CATEGORY_CONTRACTS).flatMap(id=>make(id,x=>{
   if(id==='A03')partialLifecycle(x);
   if(id==='A10'){
    x.input.subject='fixture:completion-a03';
    x.steps.push(add('restatement','independent-duplicate-witness',[['125',[5,10]]]));
   }
  })),
  ...make('A01',x=>{
   x.input.domain={obligation:{domain:[4,8,9,10],modulus:7,allowed:[0,1],polarity:'disprove'}};
   x.steps[0].newRoutes[0].facts=[['fixed-obligation',[10,2]]];
  },'-disproof'),
  ...make('A01',x=>{x.steps[0].newRoutes[0].facts[0][1].pop();},'-incomplete-root'),
  ...make('A01',x=>{x.steps[0].newRoutes[0].context='substituted-modulus-context';},'-changed-context'),
  ...make('A02',x=>{x.steps[0].newRoutes[0].facts[0][1].environment='fixture:incompatible-abi';},'-changed-environment'),
  ...make('A07',x=>{x.steps[0].newRoutes[0].facts[0][1].upperBound=63;},'-false-bound'),
  ...make('A07',x=>{
   x.steps[0].newRoutes[0].facts[0][1].upperBound=70;
   x.steps.push(add('grow','later-strict-bound',[['fixed-obligation',{upperBound:64,rows:[[3,9],[7,49],[8,64]]}]]));
  },'-split-bound'),
  ...make('A08',x=>{x.steps[0].newRoutes[0].facts[0][1]=21;},'-divisible-witness'),
  ...make('A09',x=>{
   x.input.domain.obligation.domain.splice(2,0,9);
   x.steps[0].newRoutes[0].facts[0][1].splice(2,0,[9,true]);
  },'-non-equivalence'),
  ...make('B02',x=>{
   x.input.domain.obligation.premise=mod(3,0);
   x.input.domain.obligation.domain.push(21);
   x.steps[0].newRoutes[0].facts[0][1]=[[1,false,false],[4,false,true],[6,true,true],[8,false,true],
    [12,true,true],[16,false,true],[21,true,false]];
  },'-unsound-reduction'),
  ...make('B03',x=>{x.steps[0].newRoutes[0].facts[0][1].used=false;},'-applicability-only'),
  ...make('B03',x=>{x.steps[0].newRoutes[0].facts[0][1].executed[1]=[8,true];},'-changed-task-result'),
  ...make('B06',x=>{x.steps[0].newRoutes[0].facts[0][1].splice(3,1);},'-missing-coalition'),
  ...make('D01',x=>{
   x.policy=[categoryProposal(x.input)];
   x.input.domain.tasks.push({id:'fixture:relabeled-parity-obligation',domain:[27,24,21]});
  },'-renamed-overlap'),
  ...make('D01',x=>{
   x.policy=[categoryProposal(x.input)];
   x.input.domain.tasks.push({id:'fixture:partly-repeated-parity-obligation',domain:[27,32]});
  },'-partial-overlap'),
  ...make('D01',x=>{
   x.input.domain.tasks.push({id:'fixture:disjoint-parity-obligation',domain:[32,35]});
   x.steps[0].newRoutes[0].facts.push(['fixture:disjoint-parity-obligation',[[32,true],[35,false]]]);
  },'-disjoint-obligation'),
  ...make('D01',x=>{x.steps[0].newRoutes[0].facts[0][1].shift();},'-missing-domain-member'),
  ...make('D07',x=>{x.steps[0].newRoutes[0].facts[0][1].formula=mod(8,0);},'-no-semantic-repair'),
  ...make('E06',x=>{x.steps[0].newRoutes[0].facts[0][1].consumer='fixture:unregistered-consumer';},'-changed-consumer'),
  ...make('F03',x=>{x.steps[0].newRoutes[0].facts[0][1].unaffectedAfter=['fixture:replacement-side-effect'];},'-collateral-change'),
  ...make('F07',x=>{x.steps[0].newRoutes[0].facts[0][1]='linear';},'-matched-zero'),
  ...make('A06',x=>{x.steps[0].omitRoster=true;},'-incomplete-population'),
  ...make('A06',x=>{
   x.policy=[categoryProposal(x.input)];x.policy[0].base.linear='20';
  },'-unsupported-anchor'),
  ...make('A06',x=>{
   x.input.domain={minimum:1,max:169};
   x.steps[0].newRoutes[0].facts=Array.from({length:13},(_,i)=>[String((i+1)**2),[0,i+1]]);
  },'-outside-envelope'),
  ...make('A06',x=>{
   x.policy=[categoryProposal(x.input),categoryProposal(x.input,CATEGORY_NONLINEAR)];
  },'-same-evidence-curves','simulate'),
  ...make('A06',x=>{
   x.policy=[categoryProposal(x.input),categoryProposal(x.input,CATEGORY_NONLINEAR)];
   x.steps[0].newRoutes[0].facts.length=1;
   x.steps.push(add('grow','later-disjoint-benefit',[['145',[1,12]]]));
  },'-split-evidence-curves','simulate'),
  ...make('A06',x=>{
   x.policy=[categoryProposal(x.input,CATEGORY_ADDITIVE,{from:'4',until:'10'})];
  },'-inapplicable-clock'),
  ...make('A06',newOriginPair,'-new-origin-pair'),
  ...make('A06',x=>{
   x.input.domain={minimum:1,max:169};
   x.policy=[categoryProposal(x.input,SUBSTANTIVE_ADDITIVE)];
   x.steps[0].newRoutes[0].facts=Array.from({length:13},(_,i)=>[String((i+1)**2),[0,i+1]]);
  },'-full-enrolled-range'),
  ...[...mathematicalControls,...technicalControls].flatMap(z=>make(z.category,z.change,z.suffix,'portfolio',z.expected)),
  ...Object.keys(technicalCases).flatMap(id=>make(id,independentLifecycle,'-authenticated-lifecycle')),
 ];
}
