/** Disposable fictional authority for independently prespecified test cases only.
 * Never imported by the online service, never sign arbitrary supplied inputs in its name.
 * Private keys exist in process memory only. Persist public vectors only in private engineering evidence.
 */
import {generateKeyPairSync,sign} from 'node:crypto';
import {frameId,routeId,artifactId,body,rootHead,cutHead,enrolledCategoryContext} from './evidence.mjs';
import {hash,installFictionalTrust,PROFILE,purposes,REALM,sigMessage,sorted} from './wire.mjs';
const world=String.raw`review-closed-local-fictional-world`;
const H=(t,x)=>hash('test-only:'+t,x);
export function createFixture(config){
 const signers=Object.fromEntries(purposes.map(k=>[k,generateKeyPairSync('ed25519')]));
 const fixtureSign=(purpose,body)=>({purpose,body,signature:sign(null,sigMessage(purpose,body),signers[purpose].privateKey).toString('base64')});
 const configPublic={profile:PROFILE,realm:REALM,keys:Object.fromEntries(purposes.map(k=>[k,
  signers[k].publicKey.export({format:'der',type:'spki'}).toString('base64')]))};
 const {input,steps,policy,tail:tailPolicy,weights,invalidatesTail=false, authorityCut=null, malformed=null}=config;
 const q={scope:input.scope,
  subject:input.subject,assay:input.assay,domain:input.domain,clock:'fixture:receipt-clock',
  ...(Object.hasOwn(input,'category')?{category:input.category}:{}),
  baseline:input.baseline??null,coverage_id:H('independent-enumerated-fixture-source',{world,scope:input.scope,enumeration:input.domain})};
 const f={id:frameId(q),...q};
 const common={scope:f.scope,frame:f.id};
 const origin={state:'independently-reviewed-empty-prior-submissions-in-enrolled-comparison',milestone:'0',
  source:H('explicit-empty-roster',common),...common};
 const registry=fixtureSign('registry',body({frame:f,originCensus:origin}));
 const baseRef=hash('scope-origin-record',origin);
 let previous=rootHead(f.id);
 const allRoutes=new Map(), latest=new Map(), stages=[], tails=[], routesByLabel=new Map(), receiptByKey=new Map();
 for(const [j,z] of steps.entries()){
  const revision=String(j+1), cutBase=body({...common,revision,previous}), newRoutes=[];
  for(const w of z.newRoutes){
   const occurrence=w.occurrence??'fixture:occurrence-'+w.label,member=w.member??'fixture:member-'+w.label,
    attempt=w.attempt??'fixture:attempt-'+w.label;
   const facts=w.facts.map(([coordinate,witness,required=[]])=>({
    coordinate,witness,requires:required,dependency_complete:w.dependencyComplete??true
   }));
   const artifact=artifactId(f.id,facts),context=Object.hasOwn(f,'category')&&w.context===undefined?enrolledCategoryContext(f):
    H('matched-context',{world,frame:f.id,context:w.context??'fictive-integer-arithmetic/v1'});
   const id=routeId(f.id,{occurrence,member,attempt});
   const guard=hash('fixture-same-attempt-guard',{frame:f.id,subject:f.subject,artifact,context});
   const route={id,occurrence,member,attempt,facts,artifact,consumed:w.consumed??artifact,
    context,capture:H('exact-capture',{id,artifact,context}),guard};
   allRoutes.set(id,route);newRoutes.push(route);routesByLabel.set(w.label,id);
   const person=w.actor??'fixture:alba';
   const rk=[occurrence,member,artifact].join('|');
   const claim={occurrence,member,artifact,receipt:w.receipt??'fixture:receipt-'+w.label,
    lo:w.lo??String(3*(j+1)),hi:w.hi??w.lo??String(3*(j+1)),
    roles:[{participant:person,role:w.role??'author',proof:H('observed-exact-role',{person,occurrence,member,artifact})},
     ...(w.extraRoles??[]).map(([participant,role])=>({participant,role,proof:H('observed-exact-role',{participant,role,occurrence,member,artifact})}))]};
   if(!receiptByKey.has(rk))receiptByKey.set(rk,claim);
   latest.set(id,{route:id,artifact,guard,attempt,verification:'verified',reliance:'authorized',display:'allowed',
    decisionReason:'fixture:original-exact-check-observed'});
  }
  for(const x of (z.changes??[])){
   const id=routesByLabel.get(x.label),a=latest.get(id);
   latest.set(id,{...a,...x.set});
  }
  const exact=sorted(allRoutes.keys());
  const p={...cutBase,tick:String(10+5*j),complete:z.incomplete!==true,expectedRoster:exact,
   observedRoster:z.omitRoster?exact.slice(1):exact,newRoutes,
   populationSource:H('independent-coverage-attestation',{...common,revision,scopePopulation:exact})};
  const subject=hash('authenticated-population',p);
  const c={...cutBase,population:subject,dispositions:[...latest.values()].sort((a,b)=>a.route<b.route?-1:1)};
  const r={...cutBase,population:subject,claims:[...receiptByKey.values()]};
  const t={...cutBase,population:subject,checker:hash('authenticated-checker',c),receipt:hash('authenticated-receipt-and-role-census',r),
   origin:baseRef,operation:z.operation,reason:z.reason??'fixture:purpose-limited-review'};
  const now=cutHead(p,c,r,t);
  stages.push({population:fixtureSign('population',p),receipt:fixtureSign('receipt',r),checker:fixtureSign('checker',c),
   transition:fixtureSign('transition',t)});
  if(z.approveTail&&!invalidatesTail){
   for(const v of policy.filter(f=>f.tail)){
    tails.push(fixtureSign('tail',body({...common,version:v.version,cut:now,baseAnchor:v.base.anchorRef,
     tailAnchor:v.tail.anchorRef,analysisRef:H('outside-base-range-reviewed-comparison',{frame:f.id,cut:now,version:v.version})})));
   }
  }
  previous=now;
 }
 const current=fixtureSign('current',body({...common,head:authorityCut??previous,revision:String(steps.length)}));
 const policies=policy.map(v=>fixtureSign('policy',body({...common,clock:f.clock,status:'proposed-only',...v})));
 const simulation=weights===null?null:fixtureSign('simulation',body({...common,
  currentCut:previous,status:'hypothetical-weights-only-separate-from-beneficial-ownership',
  weights:weights??[{person:'fixture:alba',weight:{n:'1',d:'1'}},{person:'fixture:bo',weight:{n:'2',d:'1'}}]}));
 const signed={registry,stages,policies,tails,simulation};
 if(malformed==='checker-signature')signed.stages.at(-1).checker.signature=signed.stages.at(-2).checker.signature;
 if(malformed==='wrong-purpose')signed.stages.at(-1).checker=signed.stages.at(-1).population;
 return {signed,public:configPublic,current,installed:installFictionalTrust(configPublic,()=>current)};
}
const segment=(lo,hi,linear,quadratic,denominator,anchor)=>({lo,hi,linear,quadratic,denominator,anchorRef:H('synthetic-anchor',anchor)});
export function proposedRules(family='mathematical-progress',options={}){
 const hi=String(options.maxAnchor??2);
 const tail=options.noTail===true?null:segment(hi,String(options.tailMax??3),'7','0','3',family+':different-review-tail');
 return [
  {version:'nonlinear-challenger-v1',from:'0',until:options.until??'100',methodology:H('general-hypothetical-rule-note',family+':quadratic-plus-linear'),
   base:segment('0',hi,'7','7','6',family+':nonlinear'),tail,scale:'100'},
  {version:'linear-baseline-v1',from:'0',until:options.until??'100',methodology:H('general-hypothetical-rule-note',family+':fixed-linear'),
   base:segment('0',hi,'7','0','3',family+':linear'),tail,scale:'100'}
 ];
}
const target=(row)=>[String(row[0]),row.slice(1)];
export function demoSpec({
 witnesses=[[25,3,4],[65,1,8],[85,2,9]],alternatives=[[25,0,5],[65,4,7]],tail=false,
 withdrawal=false,scope='fictional:rc:progress',malformed=null,incomplete=false,omitRoster=false,
 noPolicy=false,authorityCut=null,depIncomplete=false,revive=false,swappedTail=false,tailApproved=true,
 ruleOptions={},uncertain=false
}={}){
 const t=witnesses.map(target),a=alternatives.map(target);
 const stages=[
  {operation:'establish',reason:'fixture:original-verified',newRoutes:[{label:'alba-first',facts:[t[0]]}]},
  {operation:'grow',reason:'fixture:partial-overlap-and-new-effect',newRoutes:[{
   label:'bo-addition',actor:'fixture:bo',role:'proof-improver',facts:[a[0],t[1]],
   dependencyComplete:!depIncomplete,...(uncertain?{lo:'7',hi:'15'}:{})
  }]},
  {operation:'restatement',reason:'fixture:duplicate-original-receipt-not-a-new-atom',newRoutes:[{
   label:'alternate-exact-equivalent',actor:'fixture:alba',role:'checked-support',facts:[t[0]]
  }]},
  {operation:'correction',reason:'fixture:independent-exact-attempt-invalidation',newRoutes:[],changes:[
   {label:'bo-addition',set:{verification:'invalidated',reliance:'withdrawn',display:'withdrawn',
    decisionReason:'fixture:exact-independent-invalidation'}}
  ]},
  {operation:'reaffirm',reason:'fixture:independently-reverified-new-exact-attempt',newRoutes:[{
   label:'restored-exact-witness',actor:'fixture:bo',role:'proof-improver',facts:[a[1]]
  }], ...(revive?{changes:[{label:'bo-addition',set:{verification:'verified',reliance:'authorized'}}]}:{})},
  {operation:'restatement',reason:'fixture:display-only-withdrawal-no-value-change',newRoutes:[],
   changes:[{label:'restored-exact-witness',set:{display:'withdrawn',decisionReason:'fixture:qualified-visibility-hold-only'}}],
   incomplete,omitRoster}
 ];
 if(tail)stages.push({operation:'grow',newRoutes:[{label:'new-exception-witness',actor:'fixture:cyra',role:'author',facts:[t[2]]}],
  approveTail:tailApproved});
 if(withdrawal)stages.push({operation:'withdraw',newRoutes:[],
  changes:['alba-first','alternate-exact-equivalent','restored-exact-witness',...(tail?['new-exception-witness']:[])].map(label=>({
   label,set:{reliance:'withdrawn',display:'withdrawn',decisionReason:'fixture:complete-independent-reliance-withdrawal'}
  }))});
 return {input:{scope,subject:'fixture:finite-squared-sums',assay:'registered-squares/v1',domain:{max:100,minimum:1}},
  steps:stages,policy:noPolicy?[]:proposedRules('mathematical-progress',ruleOptions),
  authorityCut,malformed,invalidatesTail:swappedTail};
}
export function generateDemo(o){return createFixture(demoSpec(o));}
