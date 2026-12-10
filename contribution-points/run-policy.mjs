/** Fixed fictional demonstration using actual valuation and allocation implementations. */
import {vector,fixtureAuthority} from './engine/vectors.mjs';
import {scoreFictional} from './engine/scoring.mjs';
import {compareAllocations} from './fractional/allocation.mjs';
const a=vector({before:0,after:2,blank:true,scenario:'packaged-fixed-conservation',scope:'fixture:portable-scope',denominator:'1'});
const p=scoreFictional(a,fixtureAuthority(a));
const q=n=>({n:String(n),d:'1'});
const weights=['15','15','9','5','5','2'].map((w,n)=>({person:'fixture:portable-sim-'+n,weight:q(w)}));
const choices=[25,26].map(n=>compareAllocations({pool:q(n),weights}));
if(p.status!=='HYPOTHETICAL'||p.posting!==false||p.points!==null||p.exact?.delta?.n!=='2'||choices.some(x=>x.posting!==false||x.officialPoints!==null))
 throw Error('fixed proposed policy boundary');
console.log(JSON.stringify({profile:'portable-illustrative-policy/1',posting:false,officialPoints:null,estimate:p.exact.delta,choices},null,2));
