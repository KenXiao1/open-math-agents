import {isLifecycle,parseSelector,responseShape} from "./lifecycle-transport.mjs";
import {privateHeaders,unavailable} from "./transport.mjs";

const hex=/^[a-f0-9]{64}$/, id=/^fixture:[a-z0-9][a-z0-9_.:-]{0,135}$/,
  token=/^[A-Za-z0-9._-]{1,2048}$/, small=/^[a-z][a-z0-9-]{0,69}$/,
  integer=/^(-?[1-9][0-9]{0,18})$/, plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const viewKinds=new Set(["works","journal","movements","roles"]);
const profiles=new Set(["current-membership","all-assertions"]);
const errors=new Set(["scope-unavailable","record-not-available","index-incomplete","authority-unavailable","identity-unresolved",
  "identity-ambiguous","invalid-request","unauthorized","projection-lag","bound-exceeded","stale-cursor","unavailable","withdrawn"]);
const blank=(status,http=200)=>Response.json({status,records:[],cursor:null,officialPoints:null,posting:false},
  {status:http,headers:privateHeaders});

export function reviewEnabled(req){
  return process.env.LTS_PRIVATE_V5_REVIEW==="1"&&isLifecycle(req);
}
export function localReviewCookie(headers){
  const c=(headers.get("cookie")??"").split(";").map(s=>s.trim()).filter(s=>s.startsWith("lts_partial_lifecycle="));
  const visitor=c.length===1?c[0].slice("lts_partial_lifecycle=".length):"";
  return hex.test(visitor)?visitor:null;
}
export function parseReview(p){
  if([...p.keys()].some(k=>p.getAll(k).length!==1))return null;
  const view=p.get("view")??"works", mode=p.get("mode")??"current-membership",current=p.get("revision");
  if(!viewKinds.has(view)||!profiles.has(mode)||(current!==null&&!/^[1-9][0-9]{0,4}$/.test(current)))return null;
  const base=new URLSearchParams(p);
  for(const name of ["mode","view","revision","cursor"])base.delete(name);
  const x=parseSelector(base), cursor=p.get("cursor");
  if(!x||(cursor!==null&&!token.test(cursor))||(view!=="works"&&(!x.scope||!x.work))||
    (current!==null&&(!x.alias||!x.channel)))return null;
  return {...x,cursor,view,mode,revision:current===null?null:Number(current)};
}
export async function broker(q,visitor){
  const target=process.env.LTS_PARTIAL_SERVICE_ORIGIN,key=process.env.LTS_PARTIAL_SERVICE_CAPABILITY;
  if(!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(target||"")||!hex.test(key||"")||
    [process.env.LTS_REPLAY_SERVICE_CAPABILITY,process.env.LTS_CURRENT_LEDGER_SERVICE_CAPABILITY].includes(key))
    throw Error("isolated authenticated review broker unavailable");
  const reply=await fetch(target+"/review?"+new URLSearchParams(Object.entries(q).filter(([,v])=>v!==null)),{
    headers:{authorization:"Bearer "+key,"x-lts-partial-session":visitor},cache:"no-store",
    redirect:"error",credentials:"omit",signal:AbortSignal.timeout(6000),
  });
  if(reply.status===403)return {denied:true};
  if(reply.status!==200)throw Error("review broker did not return authorized data");
  const bytes=await reply.text();
  if(bytes.length>1000000)throw Error("bounded review output");
  return {body:JSON.parse(bytes)};
}
function shapeHistory(r,q){
  if(!plain(r)||!Array.isArray(r.records)||r.records.length>q.limit)throw Error("invalid bounded history response");
  if(errors.has(r.status)){
    if(r.records.length||r.cursor!==null)throw Error("noncurrent rows in view");
    return {status:r.status,records:[],cursor:null,posting:false,officialPoints:null};
  }
  if(r.status!=="current"||r.officialPoints!==null||r.posting!==false||r.view!==q.view||r.mode!==q.mode||r.work!==q.work||r.scope!==q.scope||
    r.identity!==null&&!id.test(r.identity??"")||q.participant!==null&&r.identity!==q.participant||q.alias&&r.identity===null||
    !id.test(r.publicationCut??"")||(r.roleCut!==null&&!id.test(r.roleCut??""))||
    !Number.isSafeInteger(r.accountingWatermark)||r.accountingWatermark<1||
    r.accountingWatermark!==r.projectionWatermark||(r.cursor!==null&&!token.test(r.cursor??""))||
    r.completeAuthorizedScope!==(r.cursor===null))throw Error("inexact current history authority");
  if(q.view==="works")return {...responseShape(r,q),work:r.work,view:r.view,mode:r.mode,roleCut:r.roleCut,
    completeAuthorizedScope:r.completeAuthorizedScope,aliasRevision:q.revision};
  const claim=x=>{
    if(x===null)return null;
    if(!plain(x)||!id.test(x.participant??"")||r.identity!==null&&x.participant!==r.identity||
      !small.test(x.role??"")||!hex.test(x.evidence??"")||!Array.isArray(x.atoms)||x.atoms.length>128||
      x.atoms.some(v=>!hex.test(v)))throw Error("invalid factual assertion");
    return {participant:x.participant,role:x.role,atoms:x.atoms,evidence:x.evidence};
  };
  let before=null;
  const records=r.records.map(x=>{
    if(!plain(x)||!Number.isSafeInteger(x.seq)||x.seq<0||!Number.isSafeInteger(x.leg)||x.leg<0||
      before!==null&&(x.seq<before[0]||x.seq===before[0]&&x.leg<=before[1]))throw Error("history row order");
    before=[x.seq,x.leg];
    const y={seq:x.seq,leg:x.leg};
    if(q.view==="roles"){
      if(!["ledger-role-assertion","assert","supersede","dispute"].includes(x.action))throw Error("unknown role action");
      if(x.action==="ledger-role-assertion"){
        if(!id.test(x.command??"")||!Number.isSafeInteger(x.recordedAccounting)||x.recordedAccounting<1)
          throw Error("first assertion lacks exact ledger cut");
        return {...y,action:x.action,claim:claim(x.claim),recordedAccounting:x.recordedAccounting,command:x.command};
      }
      if(!id.test(x.command??"")||!hex.test(x.evidence??""))throw Error("invalid role evidence");
      return {...y,action:x.action,command:x.command,evidence:x.evidence,claim:claim(x.claim),previous:claim(x.previous)};
    }
    if(!id.test(x.command??""))throw Error("invalid journal identity");
    if(q.view==="movements"){
      if(!id.test(x.participant??"")||(r.identity!==null&&r.identity!==x.participant)||
        (x.atom!==null&&!hex.test(x.atom??""))||!integer.test(x.minor??""))throw Error("invalid scoped journal movement");
      return {...y,command:x.command,participant:x.participant,atom:x.atom,minor:x.minor};
    }
    if(!small.test(x.action??""))throw Error("invalid journal action");
    return {...y,command:x.command,action:x.action};
  });
  const {status,domain,scope,work,identity,view,mode,publicationCut,roleCut,accountingWatermark,projectionWatermark,cursor,completeAuthorizedScope}=r;
  return {status,domain,scope,work,identity,view,mode,publicationCut,roleCut,accountingWatermark,projectionWatermark,cursor,records,
    completeAuthorizedScope,aliasRevision:q.revision,posting:false,officialPoints:null};
}
export async function GET(req){
  if(!reviewEnabled(req))return unavailable();
  const visitor=localReviewCookie(req.headers), q=parseReview(new URL(req.url).searchParams);
  if(!visitor)return blank("unauthorized",403);
  if(!q)return blank("invalid-request",400);
  try{
    const reply=await broker(q,visitor);
    if(reply.denied)return blank("unauthorized",403);
    return Response.json(shapeHistory(reply.body,q),{headers:privateHeaders});
  }catch{return blank("unavailable",503);}
}
