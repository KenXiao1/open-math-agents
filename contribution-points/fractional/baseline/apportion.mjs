/** Exact capacity-conserving rounding proposal for one approved fictional budget.
 * This module does not approve actors, wallets, ownership, disbursements, or rates.
 */
const gcd=(a,b)=>{while(b){[a,b]=[b,a%b]}return a;};
const q=(n,d=1n)=>{const g=gcd(n,d);return [n/g,d/g]};
const plus=([a,b],[c,d])=>q(a*d+b*c,b*d);
const eq=([a,b],[c,d])=>a===c&&b===d;
const need=(ok,r)=>{if(!ok)throw Error(r)};
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const id=x=>typeof x==='string'&&/^fixture:[a-z0-9-]{1,60}$/.test(x);
const whole=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,30})$/.test(x);
const ascii=(a,b)=>a<b?-1:a>b?1:0;
const read=x=>{
 need(plain(x)&&Object.keys(x).length===2&&whole(x.n)&&whole(x.d)&&x.d!=='0','invalid-rational-share');
 const z=[BigInt(x.n),BigInt(x.d)];need(eq(q(...z),z),'noncanonical-rational-share');return z;
};
export function apportion(scopedRoster,shares,budget,minor){
 need(Array.isArray(scopedRoster)&&Array.isArray(shares)&&scopedRoster.length===shares.length&&scopedRoster.length>0&&
      scopedRoster.length<=16&&scopedRoster.every(id)&&new Set(scopedRoster).size===scopedRoster.length,'wrong-exact-actor-roster');
 const known=new Set(scopedRoster), seen=new Set(), b=read(budget);
 need(b[0]>0n&&whole(minor)&&BigInt(minor)<=1000000000n,'wrong-approved-collective-minor');
 const M=BigInt(minor);let got=q(0n);
 const terms=shares.map(row=>{
  need(plain(row)&&Object.keys(row).length===2&&known.has(row.person)&&!seen.has(row.person),'wrong-exact-actor-roster');
  seen.add(row.person);const z=read(row.share);got=plus(got,z);const numer=M*z[0]*b[1],denom=z[1]*b[0];
  return {person:row.person,value:numer/denom,remaining:numer%denom,denom,eligible:z[0]>0n};
 });
 need(eq(got,b),'nonconserving-rational-shares');
 let remainder=M-terms.reduce((s,z)=>s+z.value,0n);
 const candidates=terms.filter(t=>t.eligible).sort((a,b)=>{
  const left=a.remaining*b.denom,right=b.remaining*a.denom;return left>right?-1:left<right?1:ascii(a.person,b.person);
 });
 need(remainder>=0n&&remainder<=BigInt(candidates.length),'invalid-rounding-remainder');
 for(const t of candidates){if(remainder===0n)break;t.value++;remainder--;}
 need(remainder===0n&&terms.reduce((s,z)=>s+z.value,0n)===M,'nonconserving-rounded-shares');
 return Object.fromEntries(terms.sort((a,b)=>ascii(a.person,b.person)).map(z=>[z.person,Number(z.value)]));
}
