/** Independently specified finite outcomes for the review, execution and service categories. */
const fixture=name=>'fixture:'+name;
const mod=modulus=>({modulus,residue:0});
const inputs=[1,6,9,12];
const beforeRows=()=>[[1,false],[6,true],[9,false],[12,true]];
const afterRows=()=>[[1,false],[6,true],[9,true],[12,true]];
const fixed=(obligation,witness)=>[{obligation},[['fixed-obligation',witness]]];
const defect=(surfaces,witness,protocol)=>{
 const context={inputs:[...inputs],target:mod(3),prior:mod(6),artifact:fixture('filed-finite-artifact'),
  surfaces:surfaces.map(fixture),protected:[1,6,12],...(protocol&&{protocol})};
 return fixed(context,witness(context));
};
const repair=t=>({artifact:t.artifact,before:beforeRows(),after:afterRows(),affected:[9]});
const discovery=t=>({artifact:t.artifact,badInputs:[9],surfaces:[...t.surfaces],surviving:[1,6,12]});
const adjudication={objection:fixture('registered-objection'),decision:fixture('independent-review-decision')};
const dependency={premise:fixture('filed-premise'),dependent:fixture('dependent-route'),survivingTarget:fixture('second-target'),
 independent:fixture('alternate-checked-route'),survivor:mod(9)};
const survivorRows=()=>[[1,false],[6,false],[9,true],[12,false]];
const attempts={originalAttempt:fixture('original-failed-attempt'),reproducedAttempt:fixture('isolated-repeat-attempt'),
 terminal:fixture('rejected-mismatched-result')};
const checkerPair={referenceChecker:fixture('reference-checker'),filedChecker:fixture('filed-output-checker'),
 adjudicator:fixture('disagreement-reviewer')};
const inspections={observations:['checker','queue'].map(surface=>({surface:fixture(surface),context:fixture(surface+'-observation'),filed:mod(6)}))};
const workflow=mode=>{
 const protocol=mode==='exposition'?{reader:fixture('separate-controlled-reader'),questions:[...inputs]}:null;
 const context={inputs:[...inputs],target:mod(3),prior:mod(6),consumer:fixture('ordinary-'+mode+'-consumer'),
  workflow:fixture(mode),protected:[1,6,12],...(protocol&&{protocol})};
 return fixed(context,{consumer:context.consumer,workflow:context.workflow,before:beforeRows(),after:afterRows(),
  ...(protocol&&{reader:protocol.reader})});
};
const implementation=(program,imports=['fixture:core'])=>({program:[...program],imports:[...imports]});
const multiply=['input','input','multiply'],square=['input','square'];
const execution=(prior,successor,versions)=>[
 {task:{job:fixture('exact-polynomial-check'),inputs:[1,2,4],coefficients:[1,0,0],
  toolchains:versions.map(v=>fixture('stack-v'+v))},prior},[['fixed-task',successor]],
];
export const technicalCases=Object.freeze({
 D02:()=>fixed({inputs:[...inputs],target:mod(3),frontier:fixture('closed-cut-alpha'),
  sources:[{source:fixture('same-as-target'),formula:mod(3)},{source:fixture('strictly-narrower'),formula:mod(6)}]},
 {frontier:fixture('closed-cut-alpha'),findings:[
  {source:fixture('same-as-target'),equivalent:true},{source:fixture('strictly-narrower'),equivalent:false}]}),
 D03:()=>fixed({inputs:[...inputs],target:mod(3),author:fixture('nia'),verifier:fixture('independent-checker')},
  {author:fixture('nia'),verifier:fixture('independent-checker'),original:afterRows(),confirmation:afterRows()}),
 D04:()=>defect(['checker'],t=>({...repair(t),observed:{...adjudication,accepted:[9]}}),structuredClone(adjudication)),
 D06:()=>defect(['checker'],t=>({...discovery(t),observed:{
  dependencyEdges:[[dependency.premise,dependency.dependent],[dependency.premise,dependency.survivingTarget]],
  dependentCheck:beforeRows(),invalidated:[9],
  surviving:{edge:[dependency.independent,dependency.survivingTarget],filed:survivorRows(),independent:survivorRows()}}}),
  structuredClone(dependency)),
 D08:()=>defect(['checker'],t=>({artifact:t.artifact,original:{attempt:attempts.originalAttempt,terminal:attempts.terminal,rows:beforeRows()},
  repeated:{attempt:attempts.reproducedAttempt,terminal:attempts.terminal,rows:beforeRows()}}),structuredClone(attempts)),
 D09:()=>defect(['checker'],t=>({...repair(t),observed:{...checkerPair,referenceOutput:afterRows(),
  filedOutput:beforeRows(),reconciledDisagreement:[9],alignedOutputs:[afterRows(),afterRows()]}}),structuredClone(checkerPair)),
 D10:()=>defect(['checker','queue'],t=>({...discovery(t),observed:t.protocol.observations.map(({surface,context})=>
  ({surface,context,output:beforeRows()}))}),structuredClone(inspections)),
 E01:()=>execution(implementation(multiply),implementation(square),[2]),
 E02:()=>execution(implementation(multiply),implementation(square),[2]),
 E03:()=>execution(implementation(multiply),implementation(square),[2]),
 E04:()=>execution(implementation(multiply,['fixture:core','fixture:legacy-format']),implementation(multiply),[1,2]),
 E05:()=>execution(implementation(square),implementation(multiply),[1,2,3]),
 F01:()=>fixed({inputs:[...inputs],left:mod(3),right:mod(6),previouslyResolved:[1,6,12],request:fixture('registered-gap')},
  {request:fixture('registered-gap'),unresolvedDistinction:[9]}),
 F02:()=>fixed({lookup:fixture('query'),required:fixture('canonical-proof'),prior:[fixture('alias'),fixture('canonical-proof')],
  protected:[fixture('accepted-neighbour')]},{lookup:fixture('query'),before:[fixture('alias'),fixture('canonical-proof')],
  after:[fixture('canonical-proof')],protected:[fixture('accepted-neighbour')]}),
 F04:()=>workflow('exposition'),
 F05:()=>defect(['write-up'],repair),
 F08:()=>defect(['catalogue'],discovery),
 F09:()=>{
  const consumer=fixture('ordinary-reproducibility-consumer'), workflowId=fixture('reproducibility');
  const inputArtifact=fixture('clean-input-primary-and-supplement');
  return fixed({inputs:[...inputs],target:mod(3),prior:mod(6),consumer,workflow:workflowId,protected:[1,6,12],
   protocol:{inputArtifact,missingInput:9,priorRecipe:['load-primary','check-remainder'],
    revisedRecipe:['load-primary','load-supplement','check-remainder']}},
  {inputArtifact,consumer,workflow:workflowId,before:[[1,false],[6,true],[9,null],[12,true]],after:afterRows()});
 },
 F10:()=>workflow('programme'),
});
export const technicalValues=Object.freeze({
 D02:'2/3',D03:'2/3',D04:'3/2',D06:'3/2',D08:'2/3',D09:'2/3',D10:'3/2',
 E01:'3/7',E02:'9/7',E03:'3/7',E04:'3/7',E05:'3/7',
 F01:'5/4',F02:'3/2',F04:'5/4',F05:'3/2',F08:'3/2',F09:'5/4',F10:'5/4',
});
const raw=x=>x.steps[0].newRoutes[0].facts[0][1];
const context=x=>x.input.domain.obligation;
const fault=(category,suffix,reason,change)=>({category,suffix,change,expected:{reason,recognized:false}});
export const technicalControls=[
 fault('D02','-missing-reference','unobserved-or-incomplete-reference-frontier',x=>raw(x).findings.pop()),
 fault('D03','-unattested-reviewer','missing-independent-author-and-verifier-receipt-roles',x=>{x.steps[0].newRoutes[0].extraRoles=[];}),
 fault('D03','-different-review-output','different-or-incomplete-confirmation-obligation',x=>{raw(x).confirmation=beforeRows();}),
 fault('D04','-disputed-affected-set','no-exact-adjudicated-or-reconciled-repair',x=>{raw(x).affected=[];}),
 fault('D06','-omitted-surviving-support','unverified-failure-or-surviving-support',x=>raw(x).surviving.pop()),
 fault('D06','-unbound-dependent-premise','missing-exact-independent-review-observation',x=>raw(x).observed.dependencyEdges.pop()),
 fault('D06','-alternate-loses-affected-row','unmatched-alternative-surviving-target',x=>{context(x).protocol.survivor=mod(4);}),
 fault('D08','-unreproduced-failure','failure-not-reproduced-on-same-attempt-input',x=>{raw(x).repeated.rows=afterRows();}),
 fault('D09','-unresolved-disagreement','no-exact-adjudicated-or-reconciled-repair',x=>{raw(x).after=beforeRows();}),
 fault('D09','-unaligned-rerun','missing-exact-independent-review-observation',x=>{raw(x).observed.alignedOutputs[1]=beforeRows();}),
 fault('D10','-only-one-affected-surface','unbound-independent-surface-observations',x=>{context(x).protocol.observations.pop();}),
 fault('E01','-shorter-but-wrong','lost-previously-checked-guarantee',x=>{raw(x).program=['input'];}),
 fault('E02','-changed-baseline-result','unproved-original-matched-guarantee',x=>{x.input.domain.prior.program=['input'];}),
 {category:'E03',suffix:'-no-live-cell-saving',expected:{zero:true},
  change:x=>{x.steps[0].newRoutes[0].facts[0][1]=structuredClone(x.input.domain.prior);}},
 fault('E04','-different-import-contract','changed-registered-import-context',x=>raw(x).imports.push('fixture:duplicate')),
 {category:'E04',suffix:'-same-transitive-closure',expected:{zero:true},change:x=>{
  x.input.domain.prior.imports=['fixture:core','fixture:duplicate','fixture:wrapper'];
  raw(x).imports=['fixture:core','fixture:wrapper'];
 }},
 fault('E05','-dropped-previous-toolchain','lost-previously-checked-guarantee',x=>{raw(x).program=['input','square-classic'];}),
 {category:'E05',suffix:'-already-fully-compatible',expected:{zero:true},change:x=>{
  x.input.domain.prior=structuredClone(raw(x));
 }},
 fault('F01','-already-resolved','unregistered-or-resolved-question',x=>{context(x).previouslyResolved=[...inputs];}),
 fault('F02','-lost-unrelated-lookup','exact-canonical-lookup-repair-not-established',x=>{raw(x).protected=[];}),
 fault('F04','-wrong-consumer','unexecuted-or-incompatible-registered-consumer-workflow',x=>{raw(x).consumer=fixture('unregistered');}),
 fault('F05','-write-up-not-fixed','no-exact-adjudicated-or-reconciled-repair',x=>{context(x).surfaces=['fixture:checker'];}),
 fault('F08','-invented-failure','unverified-failure-or-surviving-support',x=>{raw(x).badInputs=[6,9];}),
 fault('F09','-no-restored-output','unexecuted-or-incompatible-registered-consumer-workflow',x=>{raw(x).after=beforeRows();}),
 fault('F09','-wrong-input-artifact','unexecuted-or-incompatible-registered-consumer-workflow',x=>{raw(x).inputArtifact=fixture('unrelated-capture');}),
 fault('F10','-changed-protected-result','unprotected-collateral-change',x=>{context(x).protected.push(9);context(x).protected.sort((a,b)=>a-b);}),
];
