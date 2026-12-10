/** Four read-only fictional rounding challengers; never authorizes or posts. */
import {apportion} from './baseline/apportion.mjs';
import {need,cmp,actor,fields,list,Q,wire,zero,eq,add,sub,mult,div,sum,read} from './arith.mjs';

export const PROFILE='lts.fictional-allocation-challengers/1';
export const MAX_DIVISOR_WHOLE=10000n;
export const MAX_LARGEST_REMAINDER_WHOLE=1000000000n;

function weightsOf(weights){
 need(list(weights,1,16),'invalid-exact-roster');
 const seen=new Set(), normalized=weights.map(r=>{
  need(fields(r,['person','weight'])&&actor(r.person)&&!seen.has(r.person),'invalid-exact-roster');
  seen.add(r.person);return {person:r.person,quantity:read(r.weight)};
 }).sort((a,b)=>cmp(a.person,b.person));
 const total=sum(normalized.map(x=>x.quantity));
 need(total[0]>0n,'total-weights-must-be-positive');
 return {rows:normalized,total};
}

/** Core exact and carry views; no whole-pool rounding or authority inferred. */
export function exactCarry(input){
 need(fields(input,['pool','weights']),'invalid-exact-allocation-input');
 const pool=read(input.pool), origin=weightsOf(input.weights);
 const shares=origin.rows.map(({person,quantity})=>({person,share:div(quantity,origin.total)}));
 const vals=shares.map(({person,share})=>({person,share,entitlement:mult(pool,share)}));
 need(eq(sum(vals.map(z=>z.entitlement)),pool),'exact-allocation-not-conserved');
 const cs=vals.map(({person,entitlement:e})=>{
  const whole=e[0]/e[1];const residual=sub(e,Q(whole));
  need(residual[0]>=0n&&residual[0]<residual[1],'invalid-attributed-residual');
  return {person,whole,residual};
 });
 const wholeTotal=cs.reduce((s,z)=>s+z.whole,0n), residualTotal=sum(cs.map(z=>z.residual));
 need(eq(add(Q(wholeTotal),residualTotal),pool),'attributed-residual-not-conserved');
 return {
  pool:wire(pool), shareVector:shares.map(({person,share})=>({person,weight:wire(share)})),
  exact:{status:'OK',total:wire(pool),rows:vals.map(({person,entitlement})=>({person,entitlement:wire(entitlement)}))},
  carry:{status:'OK',wholeTotal:String(wholeTotal),residualTotal:wire(residualTotal),rows:cs.map(({person,whole,residual})=>({person,whole:String(whole),residual:wire(residual)}))},
 };
}
const hold=reason=>({status:'HOLD',reason,wholeTotal:null,rows:null});
const integerResult=(people,counts)=>({status:'OK',wholeTotal:String(counts.reduce((s,n)=>s+n,0n)),
 rows:people.map((person,i)=>({person,whole:String(counts[i])}))});

function apportionDivisor(rows, budget){
 const counts=rows.map(()=>0n);
 for(let assigned=0n;assigned<budget;assigned++){
  let best=-1;
  for(let i=0;i<rows.length;i++){
   const [qN,qD]=rows[i].quantity;
   if(qN===0n)continue;
   if(best<0){best=i;continue;}
   const [bN,bD]=rows[best].quantity;
   // Compare raw ratios using bounded cross products; first equal wins in ASCII order.
   if(qN*bD*(counts[best]+1n)>bN*qD*(counts[i]+1n))best=i;
  }
  need(best>=0,'divisor-roster-lost');
  counts[best]++;
 }
 return counts;
}
export function compareAllocations(input){
 const calculated=exactCarry(input), pool=read(calculated.pool), origin=weightsOf(input.weights);
 const key=origin.rows.map(x=>x.person);
 const comparison={profile:PROFILE,realm:'fictional-only',posting:false,officialPoints:null,...calculated};
 if(pool[1]!==1n)return {...comparison,largestRemainder:hold('requires-exact-integer-pool'),divisor:hold('requires-exact-integer-pool')};
 const fits=zs=>zs.every(z=>String(z[0]).length<=31&&String(z[1]).length<=31);
 let largest, divisor;
 if(pool[0]>MAX_LARGEST_REMAINDER_WHOLE)largest=hold('frozen-largest-remainder-pool-limit');
 else if(!fits([origin.total,...origin.rows.map(x=>x.quantity)]))largest=hold('frozen-largest-remainder-rational-limit');
 else{
  // Exercise the exact V4 implementation, rather than a second policy copy.
  const converted=apportion(key,origin.rows.map(({person,quantity})=>({person,share:wire(quantity)})),wire(origin.total),String(pool[0]));
  largest=integerResult(key,key.map(person=>BigInt(converted[person])));
  need(BigInt(largest.wholeTotal)===pool[0],'frozen-largest-remainder-failed-conservation');
 }
 if(pool[0]>MAX_DIVISOR_WHOLE)divisor=hold('divisor-comparison-work-limit');
 else{
  divisor=integerResult(key,apportionDivisor(origin.rows,pool[0]));
  need(BigInt(divisor.wholeTotal)===pool[0],'divisor-failed-conservation');
 }
 return {...comparison,largestRemainder:largest,divisor};
}
