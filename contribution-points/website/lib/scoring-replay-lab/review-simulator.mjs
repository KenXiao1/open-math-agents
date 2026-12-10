import {scoreFictional} from "./policy-engine/scoring.mjs";
import {vector,fixtureAuthority,id} from "./policy-engine/vectors.mjs";
import {simulateFrozenQuote} from "./fractional/scoring-adapter.mjs";
import {privateHeaders,unavailable} from "./transport.mjs";
import {broker,reviewEnabled,localReviewCookie} from "./review-transport.mjs";

const names=new Set(["progress","rounding","exceptional"]);
const boundary={profile:"lts.private.native-policy-simulator/1",realm:"fictional-only",posting:false,officialPoints:null};
const json=(b,status=200)=>Response.json({...boundary,...b},{status,headers:privateHeaders});
const scope="fictional:scope:simulated-review";
function make(policy,frame,family,before,after,extra={}){
  const sample=vector({realm:"fictional-only",scope,family,blank:before.length===0,
    scenario:frame,overrideFrame:id("measured-simulator-frame:"+frame),witness:{before,after},
    before:before.length,after:after.length,initialHi:"27",linear:"1",quadratic:"0",denominator:"1",...policy,...extra});
  // These are predeclared synthetic named scenarios, not signatures obtained
  // from caller-supplied evidence. Scope, witness and policy variations are
  // limited to the exact source inventory below and always nonposting.
  return sample;
}
const ownWeights=Object.freeze([{person:"fixture:example-first",weight:{n:"2",d:"3"}},
                                {person:"fixture:example-second",weight:{n:"1",d:"3"}}]);
const unequal=Object.freeze([15,15,9,5,5,2].map((n,i)=>({person:"fixture:example-p"+(i+1),weight:{n:String(n),d:"1"}})));
function score(label,sample,people){
  const authority=fixtureAuthority(sample), out=scoreFictional(sample,authority);
  if(out.posting!==false||out.points!==null||out.realm!=="fictional-only")throw Error("simulator is strictly nonposting");
  const actual=simulateFrozenQuote(scoreFictional,sample,authority,people);
  if(out.status==="HOLD")return {label,status:"unpriced",reason:out.reason,exact:null,allocation:null};
  if(out.status!=="HYPOTHETICAL"||actual.status!=="OK")throw Error("exact scenario held");
  return {label,status:"calculated-fictional",exact:out.exact,quantized:out.quantized,frame:actual.frame,unit:actual.unit,
    rule:actual.rule,quote:actual.quote,allocation:actual.result,count:out.verified.afterAtoms.length,
    fresh:out.verified.delta??null};
}
export function simulate(scenario){
  if(!names.has(scenario))throw Error("named registered fictional scenarios only");
  if(scenario==="progress"){
    // Each configured witness is computed, not a displayed number. All
    // n<=3 outcomes satisfy the named parity/recomposition obligation.
    const finite=[0,1,2,3].map(n=>{
      const q=Math.floor(n/2),r=n%2;
      if(2*q+r!==n||r!==0&&r!==1)throw Error("fixture witness invalid");
      return "recomposition:"+n+":"+q+":"+r;
    });
    const first=finite.slice(0,2);
    const frame="finite-parity-coverage-v1";
    const line=make({linear:"1"},frame,"mathematical-progress",first,finite);
    const quad=make({linear:"0",quadratic:"1",denominator:"2"},frame,"mathematical-progress",first,finite);
    const duplicate=make({linear:"1"},frame,"mathematical-progress",first,finite,{duplicate:true});
    const distinctReuse=["supported-interface:consumer-tested-case"];
    return {scenario,results:[score("Linear marginal",line,ownWeights),score("Curved marginal",quad,ownWeights),
      score("Same verified route also attributed (no second benefit)",duplicate,ownWeights),
      score("Separate application frame (not comparable)",make({},"independent-application-v1","transfer-reuse",[],distinctReuse),ownWeights)],
      note:"Both mathematical policies consume the same verified finite outcomes. The separately tested application uses a different measurement family. Do not combine quantities across frames."};
  }
  if(scenario==="rounding"){
    // A prespecified bounded integer fixture: n distinct inputs, each has an
    // actually verified exact parity witness, no change to shares or policy.
    function points(n){
      return Array.from({length:n},(_,i)=>{
        const q=Math.floor(i/2),r=i%2;
        if(q*2+r!==i||![0,1].includes(r))throw Error("wrong measured pool");
        return "registered-output:"+i+":"+q+":"+r;
      });
    }
    const compare=(label,n)=>score(label,make({},"fixed-shares-growing-pool","mathematical-progress",[],points(n)),unequal);
    return {scenario,results:[compare("Pool before extra verified coordinate",25),compare("Pool after extra verified coordinate",26)],
      note:"Weights and fictional rule are fixed. Largest remainder preserves quota but can reduce a person's realised amount as the pool grows. Check exact entitlements and the deterministic divisor challenger separately."};
  }
  const point=["o1","o2","o3","o4","o5","o6"].map((k,i)=>{
    const y=i*i;if(!Number.isInteger(Math.sqrt(y)))throw Error("unexpected finite witness");
    return "square-witness:"+k+":"+y;
  });
  const point2=point.slice(0,5),frame="approved-hypothetical-anchor-envelope";
  const bounded={initialHi:"4"};
  const exact={lo:"4",hi:"5",linear:"2",quadratic:"0",denominator:"1",anchorRef:id("bounded-extension-synthetic-review")};
  return {scenario,results:[score("No extended anchor (unpriced)",make(bounded,frame,"mathematical-progress",[],point2),ownWeights),
    score("Separately established fictional anchor",make({...bounded,exception:exact},frame,"mathematical-progress",[],point2),ownWeights),
    score("Outside evidenced anchor (unpriced)",make({...bounded,exception:exact},frame,"mathematical-progress",[],point),ownWeights)],
    note:"A boundedly approved continuation is not a cap and does not extrapolate beyond evidence. No official units or anchors are adopted."};
}
export async function GET(req){
  if(!reviewEnabled(req))return unavailable();
  const visitor=localReviewCookie(req.headers), p=new URL(req.url).searchParams;
  if(!visitor)return json({status:"unauthorized"},403);
  const scenario=p.get("scenario");
  if([...p.keys()].length!==1||!names.has(scenario))return json({status:"invalid-request"},400);
  try{
    // Private reviewed scope explicitly configured. The browser never supplies
    // a record or proves authority via a loopback Host header.
    const required=process.env.LTS_V5_SIMULATOR_FIXTURE_SCOPE;
    if(!/^fixture:[a-z0-9][a-z0-9:_-]{0,89}$/.test(required??""))return unavailable();
    const seen=await broker({scope:required,participant:null,alias:null,channel:null,work:null,cursor:null,
      limit:1,view:"works",mode:"current-membership",revision:null},visitor);
    if(seen.denied)return json({status:"unauthorized"},403);
    if(seen.body?.status!=="current"||seen.body?.posting!==false||seen.body?.officialPoints!==null||seen.body?.scope!==required||
      !Array.isArray(seen.body.records)||!seen.body.records.length)return json({status:"authority-unavailable"},423);
    return json({status:"bounded-proposal",...simulate(scenario)});
  }catch{return json({status:"unavailable"},503);}
}
