/** Independently reviewable finite toy facts, separated from policy expected values. */
import {createFixture,demoSpec,proposedRules} from './fixtures.mjs';
import {ADDITIVE_POLICY_VERSION, additiveProposal} from './proposed-policy.mjs';

export const packageFor=z=>({public:z.public,current:z.current,signed:z.signed,expected_installation:z.installed.id});
const input=(name,assay,domain,baseline)=>({scope:'fictional:rc:'+name,subject:'fixture:'+name,
 assay,domain,...(baseline?{baseline}:{})});
const launch=(f,w,opts={})=>({
 input:f,steps:[{operation:'establish',newRoutes:[{label:'first-checked-route',facts:[w]}]}],
 policy:proposedRules(opts.family??'fictional-axis-approval',{maxAnchor:opts.hi??2,noTail:true}),weights:null});
const t=(id,fn)=>({case:id,mode:'portfolio',config:packageFor(createFixture(fn()))});
const spec=(options={})=>()=>demoSpec(options);
function part(opts={}){
 const x=demoSpec(opts); x.steps=x.steps.slice(0,2); return x;
}
function fixedFamilySpec(name,bad=false){
 if(name==='transfer'){
  const f=input('new-use','actual-use/v1',{tasks:[{id:'fixture:square-consumer',input:[2,4,7],registeredConsumer:'fixture:registered-consumer'}]});
  return launch(f,['fixture:square-consumer',{artifact:'fixture:source-square-method',consumer:'fixture:registered-consumer',
    executed:[2,4,7],output:[4,16,49],used:!bad}],{family:'transfer-reuse'});
 }
 if(name==='negative'){
  const f=input('new-objection','failed-universal/v1',{tasks:[{id:'fixture:universal-even',modulus:2,domain:[2,4,7,10]}]});
  return launch(f,['fixture:universal-even',bad?4:7],{family:'negative-correction'});
 }
 if(name==='assurance'){
  const f=input('new-assurance','finite-assurance/v1',{tasks:[{id:'fixture:finite-parity-coverage',domain:[3,4,6]}]});
  return launch(f,['fixture:finite-parity-coverage',bad?[[4,true],[6,true]]:[[3,false],[4,true],[6,true]]],{family:'assurance'});
 }
 if(name==='service'){
  const f=input('new-lookup','catalogue-resolution/v1',{tasks:[{id:'fixture:resolves-exact-marker',required:'fixture:current-lemma',
   before:'fixture:old-wrong-lemma',after:'fixture:current-lemma',unaffectedBefore:['fixture:existing'],unaffectedAfter:['fixture:existing']}]});
  return launch(f,['fixture:resolves-exact-marker',{before:'fixture:old-wrong-lemma',after:'fixture:current-lemma',
    unaffectedBefore:['fixture:existing'],unaffectedAfter:[bad?'fixture:accidental-change':'fixture:existing']}],{family:'programme-service'});
 }
 if(name==='efficiency'){
  const f=input('new-matched-search','matched-search/v1',{target:7,input:[0,1,2,3,4,5,6,7],originMethod:'linear'},'linear');
  return launch(f,['fixed-task',bad?'different-unmatched-metric':'binary'],{family:'efficiency',hi:10});
 }
 throw Error('unrecognized independent control');
}
function additiveFixture(spec,{selector=ADDITIVE_POLICY_VERSION,mode='portfolio',tamper=false}={}){
 const proposal=additiveProposal(spec.input);
 if(tamper)proposal.base.linear='100';
 spec.policy.push(proposal);
 return {mode,selector,config:packageFor(createFixture(spec))};
}
function exactPartition(kind){
 const values=[['25',[3,4]],['29',[2,5]],['41',[4,5]],['65',[1,8]],['85',[2,9]]];
 const groups={single:[values.slice(0,4)],split:[values.slice(0,1),values.slice(1,4)],
  permuted:[[values[3]],values.slice(0,3).reverse()],all:[values]};
 const x=part({ruleOptions:{maxAnchor:5,noTail:true}});
 x.steps=groups[kind].map((facts,j)=>({operation:j===0?'establish':'grow',newRoutes:[{
  label:'partition-'+j,actor:j===0?'fixture:delta':'fixture:esme',facts
 }]}));
 return x;
}
function efficiencyTransition(withdraw){
 const x=fixedFamilySpec('efficiency');
 const first=x.steps[0].newRoutes[0];
 const change=(label)=>({label,set:{verification:'invalidated',reliance:'withdrawn',display:'withdrawn'}});
 x.steps.push({operation:'restatement',newRoutes:[{label:'baseline-alt',actor:'fixture:delta',facts:[['fixed-task','linear']]}]},
  {operation:withdraw?'withdraw':'correction',newRoutes:[],changes:[change(first.label),...(withdraw?[change('baseline-alt')]:[])]},
  {operation:'reaffirm',newRoutes:[{label:'independently-reverified-efficiency',actor:'fixture:delta',facts:first.facts}]});
 return x;
}
function efficiencyNeutralPrefix(early){
 const x=fixedFamilySpec('efficiency');
 x.steps[0].newRoutes[0].facts=[['fixed-task','linear']];
 x.steps.push(
  {operation:'restatement',newRoutes:[{label:'second-unchanged-benchmark',actor:'fixture:esme',facts:[['fixed-task','linear']]}]},
  {operation:'grow',newRoutes:[{label:'new-first-improvement',actor:'fixture:delta',facts:[['fixed-task','binary']],
   ...(early?{lo:'4'}:{})}]},
  {operation:'restatement',newRoutes:[{label:'independent-matched-improvement',actor:'fixture:esme',facts:[['fixed-task','binary']]}]}
 );
 return x;
}
function smallSumSpec(kind){
 const facts=[['5',[1,2]],['13',[2,3]]];
 const x=part({scope:'fictional:rc:independent-small-sums-'+kind,ruleOptions:{noTail:true}});
 x.input.domain={minimum:1,max:19};
 const first=x.steps[0].newRoutes[0];
 first.facts=kind==='combined'?[...facts].reverse():[facts[0]];
 if(kind==='split'){
  x.steps[1].newRoutes[0].facts=[['5',[2,1]],facts[1]];
 }else{
  x.steps.pop();
  if(kind==='invalid')first.facts=[['5',[2,2]]];
 }
 return x;
}
export function successorPlan(){
 const incumbentTie=fixedFamilySpec('efficiency');
 incumbentTie.steps[0].newRoutes[0].facts=[['fixed-task','linear']];
 return [
  ...['single','split','permuted'].map(kind=>({case:'additive-'+kind,...additiveFixture(exactPartition(kind))})),
  ...['combined','split','invalid'].map(kind=>({case:'independent-small-sums-'+kind,...additiveFixture(smallSumSpec(kind))})),
  {case:'additive-full-simulation',...additiveFixture(exactPartition('all'),{mode:'simulate'})},
  {case:'additive-wrong-reference-contract',...additiveFixture(exactPartition('single'),{tamper:true})},
  {case:'additive-verified-incumbent-tie',...additiveFixture(incumbentTie)},
  {case:'additive-neutral-then-first-improvement',...additiveFixture(efficiencyNeutralPrefix(false))},
  {case:'additive-neutral-then-early-receipt-hold',...additiveFixture(efficiencyNeutralPrefix(true))},
  {case:'additive-efficiency-correction',...additiveFixture(efficiencyTransition(false))},
  {case:'additive-efficiency-withdrawal',...additiveFixture(efficiencyTransition(true))},
  ...['transfer','negative','assurance','service','efficiency'].map(n=>({case:'additive-'+n,...additiveFixture(fixedFamilySpec(n))}))
 ];
}
export function extensionPlan(){
 const a=[
  t('independently-approved-exception',spec({tail:true})),
  t('exception-lacks-tail-approval',spec({tail:true,tailApproved:false})),
  t('exception-no-compatible-policy-tail',spec({tail:true,ruleOptions:{noTail:true}})),
  t('all-exact-support-withdrawn',spec({withdrawal:true})),
  t('incomplete-signed-source-population',spec({incomplete:true})),
  t('omitted-among-complete-roster',spec({omitRoster:true})),
  t('checker-purpose-separation',spec({malformed:'wrong-purpose'})),
  t('prior-valid-signature-not-current-check',spec({malformed:'checker-signature'})),
  t('stale-signed-head-cannot-reauthorize',spec({authorityCut:'a'.repeat(64)})),
  t('verified-unpriced-without-rule',spec({noPolicy:true})),
  t('invalidation-cannot-revive-same-attempt',spec({revive:true})),
  t('unresolved-required-dependency-fragment',spec({depIncomplete:true})),
  t('interval-crosses-proposed-policy-effective-time',()=>part({uncertain:true,ruleOptions:{until:'14'}})),
  t('late-new-effect-holds-for-historical-reconstruction',()=>{const x=part();x.steps[1].newRoutes[0].lo='2';return x;}),
  t('nonmathematical-signed-witness-refused',()=>part({witnesses:[[25,3,5],[65,1,8],[85,2,9]]})),
  t('artifact-not-actually-consumed',()=>{const x=part();x.steps[0].newRoutes[0].consumed='a'.repeat(64);return x;}),
  t('corrected-set-same-total-distinct-atoms',()=>{
   const x=part();x.steps[1]={
    operation:'correction',newRoutes:[{label:'valid-different-outcome',facts:[['65',[1,8]]]}],
    changes:[{label:'alba-first',set:{verification:'invalidated',reliance:'withdrawn'}}]
   };return x;
  }),
  t('singly-combined-filing-same-typed-endpoint',()=>{
   const x=part();x.steps=x.steps.slice(0,1); x.steps[0].newRoutes[0].facts=[['25',[3,4]],['65',[1,8]]];return x;
  }),
  t('same-original-receipt-different-real-members',()=>{
   const x=part();x.steps=x.steps.slice(0,1);
   const one=x.steps[0].newRoutes[0];one.receipt='fixture:parent-receipt';one.occurrence='fixture:parent-filing';
   x.steps[0].newRoutes.push({label:'distinct-member',actor:'fixture:bo',facts:[['65',[1,8]]],receipt:one.receipt,occurrence:one.occurrence});
   return x;
  }),
  t('same-member-different-artifact-must-have-new-receipt',()=>{
   const x=part();const one=x.steps[0].newRoutes[0],two=x.steps[1].newRoutes[0];
   one.receipt=two.receipt='fixture:one-receipt';one.occurrence=two.occurrence='fixture:one-occurrence';
   one.member=two.member='fixture:same-member';two.lo=one.lo='3';return x;
  }),
  t('exact-version-new-attempt-remains-alternative-support',()=>{
   const x=part();const one=x.steps[0].newRoutes[0];one.occurrence='fixture:one-occurrence';one.member='fixture:one-member';one.receipt='fixture:original-exact-receipt';
   x.steps[1]={operation:'restatement',newRoutes:[
    {label:'retry-check-only',occurrence:one.occurrence,member:one.member,receipt:one.receipt,facts:one.facts,lo:'3'}
   ]};return x;
  }),
  t('registered-scope-family-foreign-policy-refused',()=>{
   const x=part();x.policy[0].scope='fictional:rc:not-this-frame';return x;
  }),
  ...['transfer','negative','assurance','service','efficiency'].flatMap(n=>[
   t('fresh-'+n+'-positive',()=>fixedFamilySpec(n)),
   t('fresh-'+n+'-negative',()=>fixedFamilySpec(n,true))
  ])
 ];
 return a;
}
