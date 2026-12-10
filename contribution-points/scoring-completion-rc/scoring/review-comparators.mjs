/** Exact finite review and functional controls. These models never attest live access or checker custody. */
import {arr, ID, need, same, shape, uniq} from './wire.mjs';

const disjoint=(family,unit)=>Object.freeze({family,unit,aggregation:'disjoint-sum',better:'increase'});
export const REVIEW_ASSAYS=Object.freeze({
  'finite-novelty-screen/v2':disjoint('assurance','independently-reviewed-closed-reference-screen'),
  'finite-independent-confirmation/v2':disjoint('assurance','independent-complete-exact-confirmation-obligation'),
  'finite-adjudicated-repair/v2':disjoint('negative-correction','one-adjudicated-and-restored-functional-guarantee'),
  'finite-integrity-finding/v2':disjoint('negative-correction','one-exact-consequential-contract-failure'),
  'finite-attempt-reproduction/v2':disjoint('assurance','one-prespecified-reproduced-terminal-disposition'),
  'finite-discrepancy-resolution/v2':disjoint('assurance','one-independently-reconciled-checker-disagreement'),
  'finite-catalogue-dedup/v2':disjoint('negative-correction','one-restored-canonical-catalogue-lookup'),
  'finite-exposition-correction/v2':disjoint('negative-correction','one-restored-checked-expository-assertion'),
  'finite-workflow-enablement/v2':disjoint('programme-service','one-restored-exact-registered-consumer-workflow'),
  'finite-open-question/v2':disjoint('programme-service','one-registered-distinguishable-unresolved-query'),
});

const exact=(x,reason)=>need(x,'unsupported-typed-witness:'+reason);
const int=(x,bound=1000)=>Number.isInteger(x)&&x>=0&&x<=bound;
const values=(x,min=2)=>arr(x,min,24)&&x.every((n,i)=>int(n)&&(i===0||x[i-1]<n));
const predicate=p=>shape(p,['modulus','residue'])&&int(p.modulus,100)&&p.modulus>=2&&int(p.residue,p.modulus-1);
const at=(n,p)=>n%p.modulus===p.residue;
const rows=(inputs,p)=>inputs.map(n=>[n,at(n,p)]);
const claimRegister=(x)=>arr(x,0,16)&&x.every(v=>shape(v,['source','formula'])&&ID(v.source)&&predicate(v.formula))&&
  uniq(x.map(v=>v.source));
const mismatchNames=new Set(['finite-adjudicated-repair/v2','finite-integrity-finding/v2','finite-attempt-reproduction/v2',
  'finite-discrepancy-resolution/v2','finite-exposition-correction/v2']);
const surfaces=['fixture:catalogue','fixture:checker','fixture:queue','fixture:write-up'];
const workflowModes={F04:'fixture:exposition',F09:'fixture:reproducibility',F10:'fixture:programme'};
const boolTrace=(x)=>arr(x,1,24)&&x.every(row=>arr(row,2,2)&&int(row[0])&&typeof row[1]==='boolean');
const protocols={
 D04:['objection','decision'],D06:['premise','dependent','survivingTarget','independent','survivor'],
 D08:['originalAttempt','reproducedAttempt','terminal'],D09:['referenceChecker','filedChecker','adjudicator'],
 D10:['observations'],F04:['reader','questions'],F09:['inputArtifact','missingInput','priorRecipe','revisedRecipe'],
};

export function validateReviewDomain(name, domain, category){
  exact(shape(domain,['obligation']),'invalid-review-obligation-envelope');
  const t=domain.obligation;
  if(name==='finite-catalogue-dedup/v2'){
    exact(shape(t,['lookup','required','prior','protected'])&&ID(t.lookup)&&ID(t.required)&&
      arr(t.prior,1,16)&&t.prior.every(ID)&&arr(t.protected,1,16)&&t.protected.every(ID)&&uniq(t.protected),
      'incomplete-canonical-lookup-context');
  }else if(name==='finite-open-question/v2'){
    exact(shape(t,['inputs','left','right','previouslyResolved','request'])&&values(t.inputs)&&predicate(t.left)&&predicate(t.right)&&
      values(t.previouslyResolved,0)&&t.previouslyResolved.every(n=>t.inputs.includes(n))&&ID(t.request),
      'incomplete-registered-question-and-frontier');
  }else if(name==='finite-novelty-screen/v2'){
    exact(shape(t,['inputs','target','sources','frontier'])&&values(t.inputs)&&predicate(t.target)&&
      claimRegister(t.sources)&&ID(t.frontier),'incomplete-fixed-reference-population');
  }else if(name==='finite-independent-confirmation/v2'){
    exact(shape(t,['inputs','target','author','verifier'])&&values(t.inputs)&&predicate(t.target)&&
      ID(t.author)&&ID(t.verifier)&&t.author!==t.verifier,'missing-independent-confirmation-actors');
  }else if(name==='finite-workflow-enablement/v2'){
    exact(shape(t,['inputs','target','prior','consumer','workflow','protected',...(protocols[category]?['protocol']:[])])&&values(t.inputs)&&predicate(t.target)&&
      predicate(t.prior)&&ID(t.consumer)&&ID(t.workflow)&&values(t.protected,1)&&t.protected.every(n=>t.inputs.includes(n)),
      'incomplete-operationally-matched-workflow');
  }else if(mismatchNames.has(name)){
    exact(shape(t,['inputs','target','prior','artifact','surfaces','protected',...(protocols[category]?['protocol']:[])])&&values(t.inputs)&&
      predicate(t.target)&&predicate(t.prior)&&ID(t.artifact)&&arr(t.surfaces,1,4)&&
      uniq(t.surfaces)&&t.surfaces.every(x=>surfaces.includes(x))&&values(t.protected,1)&&
      t.protected.every(n=>t.inputs.includes(n)),'invalid-matched-review-scope');
  }
  if(protocols[category]){
    const p=t.protocol;
    exact(shape(p,protocols[category]),'unbound-independent-review-protocol');
    const identifiers=Object.entries(p).filter(([k])=>!['survivor','observations','questions','missingInput','priorRecipe','revisedRecipe'].includes(k)).map(([,v])=>v);
    exact(identifiers.every(ID)&&uniq(identifiers),'nonindependent-review-subjects');
    if(category==='D06')exact(predicate(p.survivor),'unbound-independent-survivor');
    if(category==='D08')exact(p.terminal==='fixture:rejected-mismatched-result','unregistered-terminal-failure');
    if(category==='D10')exact(arr(p.observations,2,4)&&p.observations.length===t.surfaces.length&&
      p.observations.every((x,i)=>shape(x,['surface','context','filed'])&&x.surface===t.surfaces[i]&&ID(x.context)&&predicate(x.filed))&&
      uniq(p.observations.map(x=>x.context)),'unbound-independent-surface-observations');
    if(category==='F04')exact(same(p.questions,t.inputs)&&p.reader!==t.consumer,'unbound-controlled-reader-questions');
    if(category==='F09')exact(t.inputs.includes(p.missingInput)&&!t.protected.includes(p.missingInput)&&
      same(p.priorRecipe,['load-primary','check-remainder'])&&
      same(p.revisedRecipe,['load-primary','load-supplement','check-remainder']),'unbound-clean-reproduction-recipes');
  }
}

function exactDifference(t){
  const expected=rows(t.inputs,t.target), actual=rows(t.inputs,t.prior);
  const changed=t.inputs.filter((_,i)=>expected[i][1]!==actual[i][1]);
  exact(t.protected.every(n=>!changed.includes(n)),'unprotected-collateral-change');
  return {expected,actual,changed};
}
function observedReview(category,t,{expected,actual,changed}){
  const p=t.protocol;
  if(category==='D04')return {...p,accepted:changed};
  if(category==='D06'){
    const unaffected=rows(t.inputs,p.survivor);
    exact(unaffected.some(([,ok])=>ok)&&unaffected.some(([,ok])=>!ok),'vacuous-independent-survivor');
    const dependency=expected.map(([n,needed],i)=>[n,needed&&actual[i][1]]);
    const invalidated=expected.filter(([,needed],i)=>needed&&!dependency[i][1]).map(([n])=>n);
    exact(same(invalidated,changed),'unbound-premise-and-dependent-effect');
    const survivingBefore=unaffected.map(([n,needed],i)=>[n,needed&&expected[i][1]]);
    exact(same(survivingBefore,unaffected)&&unaffected.some(([n,ok])=>ok&&invalidated.includes(n)),
      'unmatched-alternative-surviving-target');
    return {dependencyEdges:[[p.premise,p.dependent],[p.premise,p.survivingTarget]],dependentCheck:dependency,invalidated,
      surviving:{edge:[p.independent,p.survivingTarget],filed:survivingBefore,independent:unaffected}};
  }
  if(category==='D09'){
    const {modulus,residue}=t.target;
    const repeated=t.inputs.map(n=>[n,n-Math.floor(n/modulus)*modulus===residue]);
    exact(same(repeated,expected),'unresolved-aligned-checkers');
    return {...p,referenceOutput:expected,filedOutput:actual,reconciledDisagreement:changed,alignedOutputs:[expected,repeated]};
  }
  if(category==='D10')return p.observations.map(({surface,context,filed})=>{
    const output=rows(t.inputs,filed);
    const affected=t.inputs.filter((_,i)=>output[i][1]!==expected[i][1]);
    exact(same(affected,changed),'unverified-second-affected-surface');
    return {surface,context,output};
  });
  return null;
}
function reproduceRecipe(t,recipe){
  const {missingInput}=t.protocol;
  const loaded=new Set();
  for(const operation of recipe){
    if(operation==='load-primary')for(const n of t.inputs)if(n!==missingInput)loaded.add(n);
    if(operation==='load-supplement')loaded.add(missingInput);
    if(operation==='check-remainder')return t.inputs.map(n=>[n,loaded.has(n)?at(n,t.target):null]);
  }
  throw Error('unclosed-reproduction-recipe');
}

export function measureReviewWitness(frame, coordinate, witness){
  exact(coordinate==='fixed-obligation','unregistered-review-obligation');
  const {assay,category}=frame;
  const t=frame.domain.obligation;
  let guarantee, footprint, roleConstraint;
  if(assay==='finite-catalogue-dedup/v2'){
    exact(shape(witness,['lookup','before','after','protected'])&&witness.lookup===t.lookup&&same(witness.before,t.prior)&&
      same(witness.after,[t.required])&&same(witness.protected,t.protected)&&!same(t.prior,[t.required]),
      'exact-canonical-lookup-repair-not-established');
    guarantee={canonicalLookup:t.lookup,result:t.required};
    // Same exact lookup result and unaffected records also used by the legacy scoped catalogue repair.
    footprint={type:'lookup-correction',result:t.required};
  }else if(assay==='finite-open-question/v2'){
    const differences=t.inputs.filter(n=>!t.previouslyResolved.includes(n)&&at(n,t.left)!==at(n,t.right));
    exact(shape(witness,['request','unresolvedDistinction'])&&witness.request===t.request&&differences.length>0&&
      same(witness.unresolvedDistinction,differences),'unregistered-or-resolved-question');
    const alternatives=[rows(t.inputs,t.left),rows(t.inputs,t.right)];
    if(JSON.stringify(alternatives[1])<JSON.stringify(alternatives[0]))alternatives.reverse();
    guarantee={differences,alternatives};
  }else if(assay==='finite-novelty-screen/v2'){
    const target=rows(t.inputs,t.target);
    const findings=t.sources.map(s=>({source:s.source,equivalent:same(target,rows(t.inputs,s.formula))}));
    exact(shape(witness,['frontier','findings'])&&witness.frontier===t.frontier&&same(witness.findings,findings),
      'unobserved-or-incomplete-reference-frontier');
    guarantee={target,frontier:t.frontier,findings:[...findings].sort((a,b)=>a.source<b.source?-1:a.source>b.source?1:0)};
    footprint={type:'closed-reference-screen',target,frontier:t.frontier};
  }else if(category==='F09'){
    const p=t.protocol;
    const before=reproduceRecipe(t,p.priorRecipe), after=reproduceRecipe(t,p.revisedRecipe);
    exact(shape(witness,['consumer','workflow','inputArtifact','before','after'])&&t.workflow===workflowModes.F09&&
      witness.consumer===t.consumer&&witness.workflow===t.workflow&&witness.inputArtifact===p.inputArtifact&&
      same(witness.before,before)&&same(witness.after,after)&&after.every(([n,value],i)=>n===p.missingInput||value===before[i][1]),
      'unexecuted-or-incompatible-registered-consumer-workflow');
    guarantee={workflowOutput:after,consumer:t.consumer};
    footprint={type:'consumer-workflow',consumer:t.consumer,expected:after};
  }else if(assay==='finite-independent-confirmation/v2'){
    const direct=rows(t.inputs,t.target);
    const repeated=t.inputs.map(n=>{
      let r=n;
      while(r>=t.target.modulus)r-=t.target.modulus;
      return [n,r===t.target.residue];
    });
    exact(shape(witness,['author','verifier','original','confirmation'])&&witness.author===t.author&&witness.verifier===t.verifier&&
      same(witness.original,direct)&&same(witness.confirmation,repeated),'different-or-incomplete-confirmation-obligation');
    roleConstraint={author:t.author,verifier:t.verifier};
    guarantee={confirmed:direct};
  }else{
    const difference=exactDifference(t);
    const {expected,actual,changed}=difference;
    exact(changed.length>0,'no-independent-consequential-difference');
    if(assay==='finite-workflow-enablement/v2'){
      const reader=category==='F04'?t.protocol.reader:null;
      exact(t.workflow===workflowModes[category]&&shape(witness,['consumer','workflow','before','after',...(reader?['reader']:[])])&&
        witness.consumer===t.consumer&&witness.workflow===t.workflow&&same(witness.before,actual)&&same(witness.after,expected),
        'unexecuted-or-incompatible-registered-consumer-workflow');
      if(reader)exact(witness.reader===reader,'unobserved-controlled-reader');
      guarantee={workflowOutput:expected,consumer:t.consumer,protected:t.protected};
      footprint={type:'consumer-workflow',consumer:t.consumer,expected};
    }else if(assay==='finite-attempt-reproduction/v2'){
      const p=t.protocol;
      exact(shape(witness,['artifact','original','repeated'])&&witness.artifact===t.artifact&&
        same(witness.original,{attempt:p.originalAttempt,terminal:p.terminal,rows:actual})&&
        same(witness.repeated,{attempt:p.reproducedAttempt,terminal:p.terminal,rows:actual}),
        'failure-not-reproduced-on-same-attempt-input');
      guarantee={artifact:t.artifact,scope:expected,observed:actual};
    }else if(assay==='finite-integrity-finding/v2'){
      exact(shape(witness,['artifact','badInputs','surfaces','surviving',...(protocols[category]?['observed']:[])])&&witness.artifact===t.artifact&&
        same(witness.badInputs,changed)&&same(witness.surfaces,t.surfaces)&&
        same(witness.surviving,t.inputs.filter(n=>!changed.includes(n)))&&
        (category!=='D10'||t.surfaces.length>=2),'unverified-failure-or-surviving-support');
      guarantee={artifact:t.artifact,expected,changed};
    }else{
      exact(shape(witness,['artifact','before','after','affected',...(protocols[category]?['observed']:[])])&&
        boolTrace(witness.before)&&boolTrace(witness.after)&&
        witness.artifact===t.artifact&&same(witness.before,actual)&&same(witness.after,expected)&&same(witness.affected,changed)&&
        (assay!=='finite-exposition-correction/v2'||t.surfaces.includes('fixture:write-up')),
        'no-exact-adjudicated-or-reconciled-repair');
      guarantee={artifact:t.artifact,expected,changed};
    }
    const observed=observedReview(category,t,difference);
    if(observed)exact(same(witness.observed,observed),'missing-exact-independent-review-observation');
    if(assay!=='finite-workflow-enablement/v2')footprint={type:'matched-reviewed-defect',artifact:t.artifact,expected,changed};
  }
  return {quantity:'1',guarantee,...(footprint&&{footprint}),...(roleConstraint&&{roleConstraint})};
}
