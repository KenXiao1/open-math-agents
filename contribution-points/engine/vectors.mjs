// Fabricated local conformance inputs, not recorded historical/qualified category evidence.
import {isDeepStrictEqual as same} from 'node:util';
import {digest,SCHEMA,ruleCommitment,quoteCommitment} from './scoring.mjs';
import {evaluateTransition,transitionCommitment,projectionCommitment,measuredStateQuery,measuredStateCommitment,
 emptyScopeCommitment} from './collective.mjs';
export const id=s=>digest('conformance-id',s);
export const fix=x=>y=>x===y?x:null;
export const familyAxes=Object.freeze({
 'mathematical-progress':{unit:'registered-mathematical-task',aggregation:'disjoint-sum',better:'increase'},
 'transfer-reuse':{unit:'verified-application-relation',aggregation:'disjoint-sum',better:'increase'},
 'negative-correction':{unit:'confirmed-defect-free-obligation',aggregation:'disjoint-sum',better:'increase'},
 assurance:{unit:'distinct-prespecified-obligation',aggregation:'disjoint-sum',better:'increase'},
 efficiency:{unit:'bounded-resource-invocation',aggregation:'single-measure',better:'decrease'},
 'programme-service':{unit:'independent-restored-catalogue-function',aggregation:'disjoint-sum',better:'increase'}
});
export function vector({
 family='mathematical-progress',before=2,after=5,scenario='base',scope='fictional:scope',
 beforePolicy=id('hypothetical-historical-policy1'),afterPolicy=beforePolicy,overrideFrame=null,exception=null,
 initialLo='0',initialHi='10',linear='1',quadratic='0',denominator='3',duplicate=false,omitAfter=false,
 swapped=false,preview=false,withdrawn=false,realm='fictional-only',aliasConflict=false,blank=false,
 secondAxis=false,differentAfter=false,strictWindow=true,priorQuantityShift=false,axisUnit=null,witness=null
}={}){
 const x=familyAxes[family],axis={id:family,family,frame:overrideFrame??id(family+':stable-v1'),...x};
 if(axisUnit!==null)axis.unit=axisUnit;
 const extraAxis={...axis,id:axis.id+':aux',frame:id(axis.frame+':aux')};
 const axes=secondAxis?[axis,extraAxis]:[axis];
 const origin=x.better==='decrease'?'10':'0';
 const o=(n)=>x.better==='decrease'?10-n:n;
 const row=(n,status='candidate',kind='fictional-conformance-record')=>({scope,id:id('row:'+scenario+':'+n),status,kind,evidenceDigest:id('evid:'+scenario+':'+n)});
 const atom=(r,n,quantity,axisId=axis.id)=>({row:r.id,evidenceDigest:r.evidenceDigest,axis:axisId,atom:id('atom:'+scenario+':'+n),quantity:String(quantity),relationRef:id('rel:'+scenario+':'+n+':'+r.id)});
 const r0=row('original','candidate',preview?'named-finite-comparator-preview':'fictional-conformance-record');
 const r1=row('addition');
 let b=blank?[]:[r0],a=blank?[]:[withdrawn?{...r0,status:'withdrawn'}:r0],ba=[],aa=[];
 if(!blank&&x.aggregation==='disjoint-sum'){
   ba=Array.from({length:before},(_,i)=>atom(r0,i,1));
   if(!withdrawn)aa=ba.map(e=>({...e}));
   if(priorQuantityShift&&aa.length)aa[0].quantity='2';
   if(swapped&&aa.length)aa[0]={...aa[0],atom:id('swapped')};
   if(differentAfter)aa=aa.slice(1);
 }
 if(x.aggregation==='disjoint-sum'&&after>before){
   a.push(r1);
   if(!omitAfter)aa.push(...Array.from({length:after-before},(_,i)=>atom(r1,i+before,1)));
 }
 if(x.aggregation==='single-measure'){
  // Different exact quantity snapshot; independent comparison contract pins both absolute estimates for one benchmark.
  ba=[atom(r0,'before-measure',o(before))];
  if(after===before)aa=ba.map(z=>({...z}));
  else aa=[atom(r0,'after-measure',o(after))];
 }
 if(witness!==null){
   if(x.aggregation!=='disjoint-sum'||before!==witness.before.length||after!==witness.after.length)
     throw Error('sets do not match exact fixture dimensions');
   ba=witness.before.map(k=>atom(r0,'exact:'+k,1));
   aa=witness.after.map(k=>atom(witness.before.includes(k)?r0:r1,'exact:'+k,1));
 }
 if(duplicate||aliasConflict){
  const alias=row('supporter');
  a.push(alias);
  aa.push({...aa[0],row:alias.id,evidenceDigest:alias.evidenceDigest,relationRef:id('rel:equivalent-support'),quantity:aliasConflict?'2':aa[0].quantity});
 }
 if(secondAxis){
  if(x.aggregation!=='disjoint-sum')throw Error('control-only requires summable axis');
  if(b.length)ba.push(atom(r0,'aux',1,extraAxis.id));
  if(a.includes(r0))aa.push(atom(r0,'aux',1,extraAxis.id));
 }
 const proj=(label,records)=>({profile:'lts.integrated-candidate/8',status:'evaluated-synthetic',posting:false,nonposting:true,syntheticOnly:realm==='fictional-only',historical:realm!=='fictional-only',
  officialEligibility:null,valuation:null,allocation:null,ownership:null,points:null,entitlement:null,
  inputDigest:id('ingress:'+scenario+':'+label),candidateDigest:id('result:'+scenario+':'+label),
  local:[{scope,status:'evaluated'}],records});
 const p0=proj('before',b),p1=proj('after',a);
 const comparison={before:p0,after:p1,contract:{scope,beforeDigest:projectionCommitment(p0),afterDigest:projectionCommitment(p1),beforePolicy,afterPolicy,
  subjectRef:id('subject:'+scenario),windowRef:id('window:'+scenario),window:{clock:'isolated-fake-original-receipt/v1',receiptLo:'8',receiptHi:strictWindow?'9':'30',policyFrom:'0',policyUntil:'30'},
  triggerRef:id('trigger:'+scenario),comparisonRef:id('comparison:'+scenario),dependencyRef:id('dependency:'+scenario),
  coverageRef:id('coverage:'+scenario),partitionRef:id('partition:'+scenario),roleEvidenceRef:id('roles:'+scenario),
  axes,beforeAtoms:ba,afterAtoms:aa}};
 const policy={schema:SCHEMA,realm,version:'fictional-configured-law/1',scope,contractPolicy:beforePolicy,axis,origin,
  base:{lo:initialLo,hi:initialHi,linear,quadratic,denominator,anchorRef:id('base-anchor:'+family)},exception,scale:'100'};
 return {comparison,policy};
}
// Fixture-only authority. Never put this helper in a real reader or expose it to arbitrary request inputs.
export function fixtureAuthority({comparison,policy}){
 const k=comparison.contract;
 const states=['before','after'].map(side=>[measuredStateQuery(k,side),measuredStateCommitment(k,side)]);
 const pinTransition=fix(transitionCommitment(k)), pinEmptyScope=fix(emptyScopeCommitment(k));
 const resolveMeasuredState=q=>states.find(([z])=>same(z,q))?.[1]??null;
 const trust={pinTransition,pinEmptyScope,resolveMeasuredState};
 const verified=evaluateTransition(comparison,trust);
 const rule=ruleCommitment(policy),key={realm:'fictional-only',scope:policy.scope,contractPolicy:policy.contractPolicy,axis:policy.axis};
 const resolveRule=q=>same(q,key)?rule:null;
 const a=verified.deltas?.[0];
 if(!a)return {...trust,resolveRule};
 const effectSetDigest=digest('fictional-semantic-residual',{scope:policy.scope,axis:policy.axis,added:a.added,removed:a.removed});
 const quote=quoteCommitment(policy,{...verified,effectSetDigest},rule);
 const exceptional=policy.exception&&digest('fictional-exceptional-measurement-approval',{quote,rule,anchorRef:policy.exception.anchorRef});
 return {...trust,resolveRule,pinQuote:fix(quote),pinExceptional:exceptional?fix(exceptional):null};
}
