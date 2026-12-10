/** Exact fictional witness grammars, not a theorem-equivalence decision procedure. */
import {arr,canonical,hash,ID,need,same,shape,uniq,WHOLE} from './wire.mjs';
import {FINITE_OBLIGATIONS,measureFiniteObligation,validateFiniteObligation} from './finite-obligations.mjs';
import {MATHEMATICAL_COMPARATORS,measureMathematicalWitness,validateMathematicalDomain} from './mathematical-comparators.mjs';
import {EXECUTION_ASSAYS,EXECUTION_BASELINE,measureExecutionWitness,validateExecutionDomain} from './execution-comparators.mjs';
import {REVIEW_ASSAYS,measureReviewWitness,validateReviewDomain} from './review-comparators.mjs';
export const ASSAYS=Object.freeze({
 'registered-squares/v1':{family:'mathematical-progress',unit:'distinct-registered-sum-of-squares-capability',aggregation:'disjoint-sum',better:'increase'},
 'actual-use/v1':{family:'transfer-reuse',unit:'verified-registered-functional-application',aggregation:'disjoint-sum',better:'increase'},
 'failed-universal/v1':{family:'negative-correction',unit:'distinct-confirmed-false-obligation',aggregation:'disjoint-sum',better:'increase'},
 'finite-assurance/v1':{family:'assurance',unit:'independent-prespecified-assurance-obligation',aggregation:'disjoint-sum',better:'increase'},
 'catalogue-resolution/v1':{family:'programme-service',unit:'distinct-restored-catalogue-resolution-task',aggregation:'disjoint-sum',better:'increase'},
 'matched-search/v1':{family:'efficiency',unit:'exact-entry-inspections-for-one-matched-task',aggregation:'single-measure',better:'decrease'},
 ...Object.fromEntries(Object.entries(FINITE_OBLIGATIONS).map(([name,{family,unit,aggregation='disjoint-sum',better='increase'}])=>
  [name,{family,unit,aggregation,better}])),
 ...MATHEMATICAL_COMPARATORS,
 ...EXECUTION_ASSAYS,
 ...REVIEW_ASSAYS,
});
export const isSubstantiveAssay=name=>[MATHEMATICAL_COMPARATORS,EXECUTION_ASSAYS,REVIEW_ASSAYS].some(table=>Object.hasOwn(table,name));
export function expectedBaseline(assay){
 if(assay==='matched-search/v1')return 'linear';
 if(assay==='finite-bound/v1')return 'registered-prior-bound';
 if(Object.hasOwn(EXECUTION_ASSAYS,assay))return EXECUTION_BASELINE;
 return null;
}
const boundedInt=(v,max=10000)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const cell=x=>Number.isSafeInteger(x)&&Math.abs(x)<=10000;
const test=(ok,text)=>need(ok,'unsupported-typed-witness:'+text);
export function validateDomain(name,domain,category){
 if(Object.hasOwn(FINITE_OBLIGATIONS,name))return validateFiniteObligation(name,domain);
 if(Object.hasOwn(MATHEMATICAL_COMPARATORS,name))return validateMathematicalDomain(name,domain);
 if(Object.hasOwn(EXECUTION_ASSAYS,name))return validateExecutionDomain(name,domain);
 if(Object.hasOwn(REVIEW_ASSAYS,name))return validateReviewDomain(name,domain,category);
 switch(name){
 case 'registered-squares/v1':
  test(shape(domain,['max','minimum'])&&boundedInt(domain.max,10000)&&boundedInt(domain.minimum,domain.max),'squares-domain');break;
 case 'actual-use/v1':
  test(shape(domain,['tasks'])&&arr(domain.tasks,1,16)&&domain.tasks.every(z=>shape(z,['id','input','registeredConsumer'])&&ID(z.id)&&
   arr(z.input,1,16)&&z.input.every(x=>boundedInt(x,1000))&&ID(z.registeredConsumer))&&uniq(domain.tasks.map(t=>t.id)),'unknown-consumer-domain');break;
 case 'failed-universal/v1':
  test(shape(domain,['tasks'])&&arr(domain.tasks,1,32)&&domain.tasks.every(z=>shape(z,['id','modulus','domain'])&&ID(z.id)&&
   boundedInt(z.modulus,100)&&z.modulus>=2&&arr(z.domain,1,32)&&z.domain.every(x=>boundedInt(x,10000))&&uniq(z.domain))&&
   uniq(domain.tasks.map(t=>t.id)),'unregistered-obligation-domain');break;
 case 'finite-assurance/v1':
  test(shape(domain,['tasks'])&&arr(domain.tasks,1,32)&&domain.tasks.every(z=>shape(z,['id','domain'])&&ID(z.id)&&
   arr(z.domain,1,32)&&z.domain.every(x=>boundedInt(x,10000))&&uniq(z.domain))&&uniq(domain.tasks.map(t=>t.id)),'assurance-domain');break;
 case 'catalogue-resolution/v1':
  test(shape(domain,['tasks'])&&arr(domain.tasks,1,32)&&domain.tasks.every(z=>shape(z,['id','required','before','after','unaffectedBefore','unaffectedAfter'])&&
   [z.id,z.required,z.before,z.after].every(ID)&&arr(z.unaffectedBefore,0,32)&&z.unaffectedBefore.every(ID)&&
   arr(z.unaffectedAfter,0,32)&&z.unaffectedAfter.every(ID))&&uniq(domain.tasks.map(t=>t.id)),'undeclared-lookup-domain');break;
 case 'matched-search/v1':
  test(shape(domain,['target','input','originMethod'])&&boundedInt(domain.target,1000)&&arr(domain.input,2,64)&&
   domain.input.every(x=>boundedInt(x,1000))&&domain.input.includes(domain.target)&&uniq(domain.input)&&
   domain.input.every((x,j)=>j===0||x>domain.input[j-1])&&domain.originMethod==='linear','matching-task-context');break;
 default: throw Error('unsupported-assay');
 }
 // Labels do not prove disjointness. When one checked item could support
 // multiple whole obligations the current assay has no residual allocation.
 if(name==='finite-assurance/v1'||name==='failed-universal/v1'){
  const cells=new Set();
  for(const task of domain.tasks)for(const value of task.domain){
   if(name==='failed-universal/v1'&&value%task.modulus===0)continue;
   const key=canonical([task.modulus??null,value]);
   test(!cells.has(key),'overlapping-enrolled-finite-obligations');
   cells.add(key);
  }
 }else if(name==='actual-use/v1'||name==='catalogue-resolution/v1'){
  const definitions=domain.tasks.map(({id,...definition})=>canonical(definition));
  test(uniq(definitions),'duplicate-enrolled-functional-obligation');
 }
}
export function measureWitness(frame,coordinate,witness){
 const {assay,domain}=frame;
 if(Object.hasOwn(FINITE_OBLIGATIONS,assay))return measureFiniteObligation(frame,coordinate,witness);
 if(Object.hasOwn(MATHEMATICAL_COMPARATORS,assay))return measureMathematicalWitness(frame,coordinate,witness);
 if(Object.hasOwn(EXECUTION_ASSAYS,assay))return measureExecutionWitness(frame,coordinate,witness);
 if(Object.hasOwn(REVIEW_ASSAYS,assay))return measureReviewWitness(frame,coordinate,witness);
 if(assay==='registered-squares/v1'){
  test(WHOLE(coordinate)&&BigInt(coordinate)>=BigInt(domain.minimum)&&BigInt(coordinate)<=BigInt(domain.max)&&
   arr(witness,2,2)&&witness.every(z=>boundedInt(z,100))&&
   BigInt(witness[0])**2n+BigInt(witness[1])**2n===BigInt(coordinate),'wrong-exact-squared-sum');
  return {quantity:'1',guarantee:{coordinate,proposition:'exists two nonnegative integer squares summing to n within registered domain'}};
 }
 if(assay==='matched-search/v1'){
  test(coordinate==='fixed-task'&&['linear','binary'].includes(witness),'unmatched-search-method');
  let steps=0,result=-1;
  if(witness==='linear'){
   for(let j=0;j<domain.input.length;j++){steps++;if(domain.input[j]===domain.target){result=j;break;}}
  }else{
   let lo=0,hi=domain.input.length-1;
   while(lo<=hi){const j=(lo+hi)>>1;steps++;const n=domain.input[j];if(n===domain.target){result=j;break;}if(n<domain.target)lo=j+1;else hi=j-1;}
  }
  test(result===domain.input.indexOf(domain.target),'changed-result');
  return {quantity:String(steps),guarantee:{task:'index of sole registered target in exact same sorted array',result},measurementVariant:witness};
 }
 const task=domain.tasks.find(x=>x.id===coordinate);
 test(!!task,'unregistered-task');
 switch(assay){
 case 'actual-use/v1': {
  test(shape(witness,['artifact','consumer','executed','output','used'])&&ID(witness.artifact)&&
   witness.consumer===task.registeredConsumer&&witness.used===true&&same(witness.executed,task.input)&&
   same(witness.output,task.input.map(n=>n*n)),'applicability-is-not-observed-use');
  return {quantity:'1',guarantee:{task:task.id,consumer:task.registeredConsumer,exactOutput:witness.output}};
 }
 case 'failed-universal/v1':
  test(boundedInt(witness)&&task.domain.includes(witness)&&witness%task.modulus!==0,'not-an-exact-counterexample');
  return {quantity:'1',guarantee:{task:task.id,proposition:'registered finite universal divisibility claim is false'}};
 case 'finite-assurance/v1':
  test(arr(witness,1,32)&&same(witness,task.domain.map(x=>[x,x%2===0])),'missing-or-wrong-exhaustive-checked-obligation');
  return {quantity:'1',guarantee:{task:task.id,domain:task.domain,proposition:'complete parity table'}};
 case 'catalogue-resolution/v1':
  test(shape(witness,['before','after','unaffectedBefore','unaffectedAfter'])&&witness.before===task.before&&witness.after===task.after&&
   task.before!==task.required&&task.after===task.required&&same(task.unaffectedBefore,task.unaffectedAfter)&&
   same(witness.unaffectedBefore,task.unaffectedBefore)&&same(witness.unaffectedAfter,task.unaffectedAfter),'not-a-preserved-functional-repair');
  return {quantity:'1',guarantee:{task:task.id,lookup:task.required,unaffected:task.unaffectedAfter}};
 default: throw Error('unsupported-assay');
 }
}
export function datum(frame,coordinate,witness){
 const m=measureWitness(frame,coordinate,witness);
 // Other algorithms are not summed as another copy of a time saving.
 const exactMeasurement=m.measurementVariant?{exactMatchedQuantity:m.quantity}:{};
 let guarantee=m.guarantee;
 let identity={frame:frame.id,coordinate,guarantee,...exactMeasurement};
 if(Object.hasOwn(frame,'category')){
  // The checked subject and invariant task data identify a benefit. Category,
  // scope, route, task name, and filing shape may change without creating it.
  const task=frame.domain.tasks?.find(x=>x.id===coordinate);
  if(m.identity){
   guarantee=m.identity.guarantee??m.guarantee;
  }else if(frame.assay==='catalogue-resolution/v1'){
   guarantee={lookup:task.required};
  }else if(task&&!isSubstantiveAssay(frame.assay)){
   const {id,...semantics}=task;
   guarantee=Object.hasOwn(semantics,'domain')?{...semantics,domain:[...semantics.domain].sort((a,b)=>a-b)}:semantics;
  }else if(frame.assay==='matched-search/v1')guarantee={input:frame.domain.input,target:frame.domain.target,result:m.guarantee.result};
  identity={subject:frame.subject,...(m.identity??{assay:frame.assay,guarantee}),...exactMeasurement};
 }
 const footprint=m.footprint??(frame.category==='F03'?
  {type:'lookup-correction',result:guarantee.lookup}:null);
 const reservation=footprint?hash('matched-economic-footprint',{subject:frame.subject,...footprint}):null;
 return {id:hash('exact-measurement-atom',identity),proposition:hash('exact-guarded-proposition',guarantee),
  quantity:m.quantity,label:coordinate,witnessMethod:m.measurementVariant??null,
  ...(reservation&&{reservation}),...(m.roleConstraint&&{roleConstraint:m.roleConstraint})};
}
export function baselineDatum(frame){
 return datum(frame,frame.assay==='finite-bound/v1'?'fixed-obligation':'fixed-task',frame.baseline);
}
