/** Closed, independently specified finite propositions and comparisons. */
import {arr,canonical,ID,need,same,shape} from './wire.mjs';

const natural=(x,max=10000)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const values=(x,max=1000)=>arr(x,1,32)&&x.every((n,i)=>natural(n,max)&&(i===0||n>x[i-1]));
const exact=(v,why)=>need(v,'unsupported-typed-witness:'+why);
const residue=(n,modulus)=>n*n%modulus;
const mod=n=>natural(n,100)&&n>=2;
const predicate=p=>shape(p,['modulus','residue'])&&mod(p.modulus)&&natural(p.residue,p.modulus-1);
const predicateAt=(n,p)=>n%p.modulus===p.residue;
const table=(domain,p)=>domain.map(n=>[n,predicateAt(n,p)]);
const boundValue=(x,low)=>natural(x,1_000_000)&&x>=low;

// Every experiment has a fixed enrolled population. These contracts derive
// truth and strict change from the exact observations, never a caller's flag.
export const FINITE_OBLIGATIONS=Object.freeze({
 'finite-root/v1':{
  family:'mathematical-progress',unit:'closed-registered-finite-modular-proposition',
  enroll:t=>shape(t,['domain','modulus','allowed','polarity'])&&values(t.domain)&&mod(t.modulus)&&
   values(t.allowed,t.modulus-1)&&['prove','disprove'].includes(t.polarity),
  verify(t,w){
   const rows=t.domain.map(n=>[n,residue(n,t.modulus)]);
   const holds=y=>t.allowed.includes(y);
   if(t.polarity==='prove'){
    exact(same(rows,w)&&rows.every(([,y])=>holds(y)),'incomplete-or-false-root-proof');
   }else{
    exact(rows.some(row=>same(row,w)&&!holds(row[1])),'counterexample-outside-registered-root');
   }
   return {truth:t.polarity==='prove'};
  },
 },
 'finite-bound/v1':{
  family:'mathematical-progress',unit:'exact-certified-same-domain-square-upper-bound',aggregation:'single-measure',better:'decrease',
  enroll:t=>shape(t,['domain','priorBound'])&&values(t.domain)&&boundValue(t.priorBound,t.domain.at(-1)**2),
  verify(t,w){
   const rows=t.domain.map(n=>[n,n*n]);
   const upperBound=w==='registered-prior-bound'?t.priorBound:w?.upperBound;
   exact(boundValue(upperBound,rows.at(-1)[1])&&
    (w==='registered-prior-bound'||shape(w,['upperBound','rows'])&&same(w.rows,rows)),'same-domain-stronger-bound-not-proved');
   return {function:'square',upperBound};
  },
 },
 'finite-equivalence/v1':{
  family:'mathematical-progress',unit:'registered-finite-predicate-transport',
  enroll:t=>shape(t,['domain','left','right'])&&values(t.domain)&&predicate(t.left)&&predicate(t.right)&&
   !same(t.left,t.right)&&canonical(t.left)<canonical(t.right),
  verify(t,w){
   const left=table(t.domain,t.left),right=table(t.domain,t.right);
   exact(same(w,left)&&same(left,right)&&left.some(([,yes])=>yes)&&left.some(([,yes])=>!yes),
    'non-equivalent-or-vacuous-registered-transport');
   return {equivalent:true};
  },
 },
 'finite-reduction/v1':{
  family:'mathematical-progress',unit:'registered-sound-finite-reduction',
  enroll:t=>shape(t,['domain','premise','goal'])&&values(t.domain)&&predicate(t.premise)&&predicate(t.goal)&&
   !same(t.premise,t.goal),
  verify(t,w){
   const rows=t.domain.map(n=>[n,predicateAt(n,t.premise),predicateAt(n,t.goal)]);
   exact(same(w,rows)&&rows.every(([,p,q])=>!p||q)&&rows.some(([,p])=>p)&&rows.some(([,p,q])=>!p&&q),
    'unsupported-or-vacuous-sufficient-reduction');
   return {implication:true};
  },
 },
 'applied-sieve/v1':{
  family:'transfer-reuse',unit:'registered-preserved-actual-sieve-adoption',
  enroll:t=>shape(t,['domain','target','registeredPlan','registeredConsumer'])&&values(t.domain)&&predicate(t.target)&&
   t.target.modulus%2===0&&ID(t.registeredPlan)&&ID(t.registeredConsumer),
  verify(t,w){
   const routed=t.domain.filter(n=>n%2===t.target.residue%2);
   const original=table(t.domain,t.target);
   const actual=t.domain.map(n=>[n,routed.includes(n)&&predicateAt(n,t.target)]);
   exact(shape(w,['routed','executed','used','plan','consumer'])&&w.used===true&&w.plan===t.registeredPlan&&
    w.consumer===t.registeredConsumer&&same(w.routed,routed)&&same(w.executed,actual)&&
    same(actual,original)&&routed.length<t.domain.length&&routed.length>0&&actual.some(([,yes])=>yes),
    'observed-adoption-or-same-task-outcome-unproved');
   return {accepted:actual.filter(([,yes])=>yes).map(([n])=>n)};
  },
 },
 'finite-statement-gap/v1':{
  family:'negative-correction',unit:'verified-registered-statement-mismatch',
  enroll:t=>shape(t,['domain','intended','filed'])&&values(t.domain)&&predicate(t.intended)&&predicate(t.filed)&&
   !same(t.intended,t.filed),
  verify(t,w){
   const gaps=t.domain.filter(n=>predicateAt(n,t.intended)!==predicateAt(n,t.filed));
   exact(gaps.length>0&&same(w,gaps),'wrong-or-incomplete-intended-statement-gap');
   return {gaps};
  },
 },
 'finite-statement-repair/v1':{
  family:'negative-correction',unit:'restored-registered-finite-statement-fidelity',
  enroll:t=>shape(t,['domain','intended','priorFormalization'])&&values(t.domain)&&predicate(t.intended)&&
   predicate(t.priorFormalization)&&!same(t.intended,t.priorFormalization),
  verify(t,w){
   const expected=table(t.domain,t.intended),old=table(t.domain,t.priorFormalization);
   exact(shape(w,['prior','repaired','formula'])&&predicate(w.formula)&&same(w.prior,old)&&!same(old,expected)&&
    same(w.repaired,expected)&&same(table(t.domain,w.formula),expected),'prior-mismatch-or-restored-fidelity-unproved');
   return {gapsCorrected:expected.filter(([,a],i)=>a!==old[i][1]).map(([n])=>n)};
  },
 },
 'finite-known-interface/v1':{
  family:'transfer-reuse',unit:'executed-faithful-finite-formal-interface',
  enroll:t=>shape(t,['domain','priorMathematics','environment','registeredConsumer'])&&values(t.domain)&&
   predicate(t.priorMathematics)&&ID(t.environment)&&ID(t.registeredConsumer),
  verify(t,w){
   const expected=table(t.domain,t.priorMathematics);
   exact(shape(w,['formula','module','environment','consumer','executed','used'])&&predicate(w.formula)&&ID(w.module)&&
    w.environment===t.environment&&w.consumer===t.registeredConsumer&&w.used===true&&same(w.executed,expected)&&
    same(table(t.domain,w.formula),expected)&&expected.some(([,yes])=>yes)&&expected.some(([,yes])=>!yes),
    'faithful-formal-interface-or-registered-execution-unproved');
   return {executed:expected};
  },
 },
 'finite-assembly/v1':{
  family:'mathematical-progress',unit:'independently-distinguished-finite-assembly-outcomes',
  enroll:t=>shape(t,['left','right','minimumLeft','maximumRight','targetSum'])&&values(t.left,100)&&values(t.right,100)&&
   natural(t.minimumLeft,100)&&natural(t.maximumRight,100)&&natural(t.targetSum,200),
  verify(t,w){
   const left=t.left.filter(n=>n>=t.minimumLeft),right=t.right.filter(n=>n<=t.maximumRight);
   const joint=left.flatMap(a=>right.filter(b=>a<b&&a+b===t.targetSum).map(b=>[a,b]));
   exact(left.length>0&&right.length>0&&joint.length>0,'unmeasurable-standalone-or-joint-use');
   const coalitions=Array.from({length:8},(_,mask)=>({
    left:mask&1?left:[],right:mask&2?right:[],joint:mask===7?joint:[],
   }));
   exact(same(w,coalitions),'incomplete-or-wrong-coalition-counterfactuals');
   // Functional outcomes establish neither component ownership nor a common
   // numeric unit for standalone tables and irreducible pair selection.
   return {standaloneLeft:left,standaloneRight:right,joint};
  },
 },
});

export function validateFiniteObligation(name,domain){
 const definition=FINITE_OBLIGATIONS[name];
 exact(shape(domain,['obligation'])&&definition.enroll(domain.obligation),'incompatible-registered-finite-context');
}

export function measureFiniteObligation(frame,coordinate,witness){
 exact(coordinate==='fixed-obligation','unregistered-finite-obligation');
 const {assay,domain}=frame;
 const result=FINITE_OBLIGATIONS[assay].verify(domain.obligation,witness);
 if(assay==='finite-bound/v1')return {quantity:String(result.upperBound),
  guarantee:{function:'square',domain:domain.obligation.domain},measurementVariant:'square-bound'};
 if(assay==='finite-root/v1'){
  const t=domain.obligation;
  // Only realized truth values on the entire enrolled finite domain matter.
  return {quantity:'1',guarantee:{rows:t.domain.map(n=>[n,t.allowed.includes(residue(n,t.modulus))]),truth:result.truth}};
 }
 return {quantity:'1',guarantee:{obligation:domain.obligation,result}};
}
