/** Exact bounded arithmetic for fictional entitlement research, not a money API. */
const DIGITS=36;
const wholeRe=/^(0|[1-9][0-9]{0,35})$/;
const signedRe=/^(0|-?[1-9][0-9]{0,35})$/;
export const need=(ok,reason)=>{if(!ok)throw new Error(reason);};
export const cmp=(a,b)=>a<b?-1:a>b?1:0;
export const actor=x=>typeof x==='string'&&/^fixture:[a-z0-9-]{1,60}$/.test(x);
export const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const wholeText=x=>typeof x==='string'&&wholeRe.test(x);
export const signedText=x=>typeof x==='string'&&signedRe.test(x);
export function fields(x,expected){
 if(x===null||typeof x!=='object'||Object.getPrototypeOf(x)!==Object.prototype||Object.getOwnPropertySymbols(x).length!==0)return false;
 const desc=Object.getOwnPropertyDescriptors(x);
 return Object.keys(desc).length===expected.length&&expected.every(k=>Object.hasOwn(desc,k)&&desc[k].enumerable&&Object.hasOwn(desc[k],'value'));
}
export function list(x, min, max){
 if(!Array.isArray(x)||Object.getPrototypeOf(x)!==Array.prototype||x.length<min||x.length>max||Object.getOwnPropertySymbols(x).length!==0)return false;
 const desc=Object.getOwnPropertyDescriptors(x);
 return Object.keys(desc).length===x.length+1&&Array.from({length:x.length},(_,i)=>Object.hasOwn(desc,i)&&desc[i].enumerable&&Object.hasOwn(desc[i],'value')).every(Boolean);
}
export function gcd(a,b){if(a<0n)a=-a;while(b!==0n){[a,b]=[b,a%b];}return a;}
const textDigits=z=>String(z<0n?-z:z).length;
export function Q(n,d=1n){
 need(d>0n,'invalid-positive-denominator');
 const g=gcd(n,d), a=n/g,b=d/g;
 need(textDigits(a)<=DIGITS&&textDigits(b)<=DIGITS,'bounded-rational-envelope-exceeded');
 return [a,b];
}
export const wire=([n,d])=>({n:String(n),d:String(d)});
export const zero=Object.freeze([0n,1n]);
export const eq=([a,b],[c,d])=>a===c&&b===d;
export const add=([a,b],[c,d])=>Q(a*d+b*c,b*d);
export const sub=([a,b],[c,d])=>Q(a*d-b*c,b*d);
export const mult=([a,b],[c,d])=>Q(a*c,b*d);
export const div=([a,b],[c,d])=>{need(c>0n,'invalid-rational-divisor');return Q(a*d,b*c);};
export const compare=([a,b],[c,d])=>cmp(a*d,c*b);
export const sum=zs=>zs.reduce(add,zero);
export function read(x,signed=false){
 need(fields(x,['n','d'])&&(signed?signedText(x.n):wholeText(x.n))&&wholeText(x.d)&&x.d!=='0','invalid-rational-wire');
 const raw=[BigInt(x.n),BigInt(x.d)], q=Q(...raw);
 need(eq(q,raw),'noncanonical-rational-wire');
 return q;
}
