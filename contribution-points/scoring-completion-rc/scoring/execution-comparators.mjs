/** Deterministic fictional checker work over a closed stack language. No untrusted code is run. */
import {arr, ID, need, same, shape, uniq} from './wire.mjs';

const baseline = 'enrolled-execution-baseline';
const dialects = ['fixture:stack-v1', 'fixture:stack-v2', 'fixture:stack-v3'];
const dependencies={
  'fixture:core':[],
  'fixture:duplicate':['fixture:core'],
  'fixture:legacy-format':['fixture:core'],
  'fixture:wrapper':['fixture:duplicate'],
};
const metrics = {
  'matched-proof-encoding/v2': ['words', 'canonical-proof-encoding-words-in-matched-task'],
  'matched-checker-work/v2': ['work', 'exact-interpreter-instructions-in-matched-task'],
  'matched-live-storage/v2': ['peak', 'peak-live-stack-cells-in-matched-task'],
  'matched-checked-dependencies/v2': ['imports', 'registered-transitive-checked-dependencies-in-matched-task'],
  'matched-toolchain-failures/v2': ['failures', 'failed-prespecified-toolchains-for-matched-guarantee'],
};
export const EXECUTION_BASELINE = baseline;
export const EXECUTION_ASSAYS = Object.freeze(Object.fromEntries(Object.entries(metrics).map(([name,[,unit]]) =>
  [name,Object.freeze({family:'efficiency',unit,aggregation:'single-measure',better:'decrease'})])));
const exact=(value,reason)=>need(value,'unsupported-typed-witness:'+reason);
const small=(n,bound)=>Number.isInteger(n)&&Math.abs(n)<=bound;
const ordered=xs=>xs.every((v,i)=>i===0||xs[i-1]<v);
const validProgram=p=>arr(p,1,24)&&p.every(op=>
  ['input','add','multiply','square','duplicate','square-classic'].includes(op)||
  arr(op,2,2)&&op[0]==='constant'&&small(op[1],20));
const validImplementation=x=>shape(x,['program','imports'])&&validProgram(x.program)&&
  arr(x.imports,1,Object.keys(dependencies).length)&&ordered(x.imports)&&x.imports.every(m=>Object.hasOwn(dependencies,m));

function closure(roots){
  const resolved=new Set(roots);
  for(const name of resolved)for(const prerequisite of dependencies[name])resolved.add(prerequisite);
  return resolved;
}

// Elementary affine/quadratic evaluation is the independently enrolled guarantee.
const wanted=(n,[a,b,c])=>a*n*n+b*n+c;

function run(program, n, imports, dialect) {
  const stack=[];
  let peak=0;
  for(const op of program){
    if(Array.isArray(op))stack.push(op[1]);
    else if(op==='input')stack.push(n);
    else {
      if(!stack.length)return null;
      if(op==='duplicate'){
        if(!imports.has('fixture:duplicate'))return null;
        stack.push(stack.at(-1));
      }else if(op==='square'||op==='square-classic'){
        if(op==='square'&&dialect===dialects[0]||op==='square-classic'&&dialect===dialects[2])return null;
        stack.push(stack.pop()**2);
      }else{
        if(stack.length<2)return null;
        const right=stack.pop(), left=stack.pop();
        stack.push(op==='add'?left+right:left*right);
      }
    }
    if(!small(stack.at(-1),1_000_000))return null;
    peak=Math.max(peak,stack.length);
  }
  return stack.length===1?{result:stack[0],peak}:null;
}

function observe(task, implementation) {
  const {program}=implementation;
  const imports=closure(implementation.imports);
  const outcomes=task.toolchains.map(dialect=>task.inputs.map(n=>run(program,n,imports,dialect)));
  const compatible=outcomes.map(rows=>rows.every((r,i)=>r?.result===wanted(task.inputs[i],task.coefficients)));
  const failures=compatible.filter(v=>!v).length;
  const peak=Math.max(0,...outcomes.flat().filter(Boolean).map(r=>r.peak));
  return {compatible,failures,peak,words:program.reduce((sum,op)=>sum+(Array.isArray(op)?op.length:1),0),
    work:program.length*task.inputs.length*task.toolchains.length,imports:imports.size};
}

export function validateExecutionDomain(name, domain){
  exact(shape(domain,['task','prior'])&&shape(domain.task,['job','inputs','coefficients','toolchains'])&&ID(domain.task.job)&&
    arr(domain.task.inputs,2,12)&&domain.task.inputs.every(v=>small(v,20))&&ordered(domain.task.inputs)&&
    arr(domain.task.coefficients,3,3)&&domain.task.coefficients.every(v=>small(v,20))&&
    arr(domain.task.toolchains,1,dialects.length)&&ordered(domain.task.toolchains)&&domain.task.toolchains.every(t=>dialects.includes(t))&&
    validImplementation(domain.prior),'invalid-matched-execution-context');
  const original=observe(domain.task,domain.prior);
  const robust=metrics[name][0]==='failures';
  exact(robust?original.compatible.some(Boolean)&&domain.task.toolchains.length>1:original.failures===0,
    'unproved-original-matched-guarantee');
}

export function measureExecutionWitness(frame, coordinate, witness){
  const {assay,domain}=frame;
  exact(coordinate==='fixed-task','unregistered-matched-execution-task');
  const original=observe(domain.task,domain.prior);
  const dimension=metrics[assay][0];
  let observation=original;
  if(witness!==baseline){
    exact(validImplementation(witness),'invalid-matched-program-or-import-roster');
    observation=observe(domain.task,witness);
    exact(original.compatible.every((ok,i)=>!ok||observation.compatible[i]),'lost-previously-checked-guarantee');
    if(dimension==='imports')exact(witness.imports.every(x=>domain.prior.imports.includes(x)),'changed-registered-import-context');
  }
  const quantity=String(observation[dimension]);
  // Price exactly one dimension at a time for this unchanged enrolled task.
  // The reservation excludes the chosen metric, algorithms and filing labels.
  const {inputs,coefficients,toolchains}=domain.task;
  const task={inputs,results:inputs.map(n=>wanted(n,coefficients)),toolchains};
  const guarantee={task,guarantee:'matched-polynomial-results-and-preserved-toolchain-successes'};
  return {quantity,guarantee,measurementVariant:dimension,footprint:{type:'matched-checker-task',coefficients}};
}

export function executionMaximum(frame){
  return Number(measureExecutionWitness(frame,'fixed-task',baseline).quantity);
}
