const headers = Object.freeze({"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Vary":"Cookie","Cross-Origin-Resource-Policy":"same-origin"});
export const privateHeaders = headers;
export const unavailable = () => new Response("Not available",{status:404,headers});
export function isPrivateReplay(req) {
  const u = new URL(req.url), origin = process.env.LTS_REPLAY_APP_ORIGIN;
  if(req.method!=="GET"||process.env.LTS_PRIVATE_REPLAY_LAB!=="1"||u.protocol!=="http:"||u.username||u.password)return false;
  if(u.hostname==="127.0.0.1"&&u.origin===origin)return !req.headers.has("host")||req.headers.get("host")===u.host;
  // Next 16.4.6 can reconstruct localhost for a request received by the actual
  // 127.0.0.1 listener. Accept only this configured local adapter and its exact
  // port and original numeric Host. Host does not authorize either data realm.
  if(process.env.LTS_REPLAY_NEXT_LOOPBACK_CANONICAL!=="1"||u.hostname!=="localhost"||
      !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(origin||""))return false;
  const bound=new URL(origin);
  return u.port===bound.port&&req.headers.get("host")===bound.host;
}
function cookie(req) {
  const all = (req.headers.get("cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith("lts_replay_fixture="));
  const value = all.length===1 ? all[0].slice("lts_replay_fixture=".length) : "";
  return /^[a-f0-9]{64}$/.test(value) ? value : null;
}
export function normalizedCut(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s.slice(0,-1)+".000Z";
}
export function parseQuery(q) {
  const cut=q.get("cut"), mode=q.get("mode");
  return q.size===2 && q.getAll("cut").length===1 && q.getAll("mode").length===1 &&
    normalizedCut(cut) && ["as-known","retrospective"].includes(mode) ? {cut,mode} : null;
}
const denied = (s,status) => Response.json({status:s,rows:[],officialPoints:null}, {status,headers});
const txt = (a,m=320) => typeof a==="string" && a.length>0 && a.length<=m;
const int = a => Number.isSafeInteger(a) && a>=0 && a<=2000000;
const digest = a => typeof a==="string" && /^(?:[a-f0-9]{64}|[a-f0-9]{40})$/.test(a);
const observed = (s) => normalizedCut(s) || typeof s==="string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString()===s;
const classifications = new Set(["opened","merged","closed-unmerged","revision","statement","partial","checked","withdrawn","restored","correction","re-admitted","checker-fault-no-verdict","accepted-reported","pr-interim-closed","pr-reopened","compile-rejection-reported","procedural-rejection-reported","queue-policy-closure-reported"]);
function acceptableHistoricalLink(s,n) {
  return s==="https://github.com/lefttosolve2/open-math-agents/pull/"+n;
}
function historical(row) {
  if(!row || !int(row.pr) || row.pr===0 || !txt(row.title) || !acceptableHistoricalLink(row.link,row.pr) ||
     !classifications.has(row.kind) || !normalizedCut(row.eventTime) ||
     (row.observedAt!==null&&!observed(row.observedAt)) ||
     (row.recordHash!==null&&!digest(row.recordHash)) || ![null,"admitted","not-established","held"].includes(row.recognition)) throw Error("unsupported replay fact");
  return {pr:row.pr,title:row.title,link:row.link,kind:row.kind,eventTime:row.eventTime,observedAt:row.observedAt,recordHash:row.recordHash,recognition:row.recognition};
}
function indexRat(x) {
  if(!x || typeof x.n!=="string" || typeof x.d!=="string" || !/^-?\d{1,100}$/.test(x.n) || !/^[1-9]\d{0,99}$/.test(x.d)) throw Error("unbound toy numerical values");
  return {n:x.n,d:x.d};
}
function numerical(p) {
  if(p===null)return null;
  if(p?.profile!=="lts.replay-collective-policy/1"||p?.realm!=="fictional-policy-demonstration"||p.status!=="HYPOTHETICAL"||p.posting!==false||p.points!==null||p.individualBalances!==null||p.rank!==null||p?.index?.unit!=="fictional-collective-index")throw Error("separate realm required");
  return {unit:p.index.unit,before:indexRat(p.index.before),after:indexRat(p.index.after),additional:indexRat(p.index.additional)};
}
function accounting(a) {
  if(a===null)return null;
  if(a?.realm!=="fictional-accounting-only"||a.nonposting!==true||a.earned!==false||a.officialIssued!==false||a.units!=="shadow_minor_units")throw Error("accounting realm required");
  const states=[];
  for(const name of ["original","staged","committedBeforeProjection","projected"]){
    const s=a?.e02?.states?.[name];
    if(!int(s?.bookedCollectiveMinor)||!int(s?.projectionCollectiveMinor)) throw Error("unbound accounting");
    states.push({name,booked:s.bookedCollectiveMinor,projected:s.projectionCollectiveMinor});
  }
  return {units:a.units,states};
}
export function checkProjection(x,q) {
  if(!x||x.realm!=="bounded-public-historical-source"||x.mode!==q.mode||x.cut!==q.cut||x.officialPoints!==null||x.authoritativePriority!==false||
    !normalizedCut(x.begin)||!normalizedCut(x.end)||x.cut<x.begin||x.cut>=x.end||
    !x.coverage||x.coverage.fullWindow!==false||!int(x.coverage.selected)||!int(x.coverage.matched)||!txt(x.coverage.disposition,900)||
    !Array.isArray(x.rows)||x.rows.length>80||!Array.isArray(x.availableCuts)||x.availableCuts.length>80||
    !x.availableCuts.every(z=>normalizedCut(z)&&z>=x.begin&&z<x.end&&(q.mode==="retrospective"||z<=q.cut))||!digest(x.eventCorpusDigest)) throw Error("bad replay projection");
  const rows=x.rows.map(historical);
  if(rows.some(r=>r.eventTime>x.cut || (q.mode==="as-known"&&(!r.observedAt||Date.parse(r.observedAt)>Date.parse(x.cut))))) throw Error("future event or evidence cannot escape projection");
  const held=x.heldUndated??[];
  if(!Array.isArray(held)||held.length>80||(q.mode==="as-known"&&held.length)||
      held.some(e=>!e||!int(e.pr)||e.pr<1||e.pr>8||e.disposition!=="undated-not-positioned"))throw Error("unsupported held evidence");
  const heldUndated=held.map(e=>({pr:e.pr,disposition:e.disposition}));
  let laterStudy=null;
  if(x.laterStudy!==null){
    const l=x.laterStudy;
    if(q.mode!=="retrospective"||l?.pr!==5||!int(l.numberOfTestedValidWitnesses)||l.priorArtAlreadyDocumented!==true||!digest(l.linkedProof)||l.novelEffect!==null||l.valuation!==null)throw Error("unknown math scope");
    laterStudy={pr:5,numberOfTestedValidWitnesses:l.numberOfTestedValidWitnesses,priorArtAlreadyDocumented:true,linkedProof:l.linkedProof,novelEffect:null,valuation:null};
  }
  const known=["incomplete","supported-as-of-subset","unavailable"].includes(x.status) ? x.status : (()=>{throw Error("unknown projection status")})();
  return {status:known,mode:x.mode,cut:x.cut,begin:x.begin,end:x.end,rows,availableCuts:x.availableCuts,coverage:{selected:x.coverage.selected,matched:x.coverage.matched,fullWindow:false,disposition:x.coverage.disposition},eventCorpusDigest:x.eventCorpusDigest,projectionDigest:digest(x.projectionDigest)?x.projectionDigest:null,laterStudy,
    heldUndated,officialPoints:null,authoritativePriority:false};
}
async function relay(req,path,transform) {
  const visitor=cookie(req);
  if(!visitor)return denied("unauthorized",403);
  const service=process.env.LTS_REPLAY_SERVICE_ORIGIN;
  const key=process.env.LTS_REPLAY_SERVICE_CAPABILITY;
  if(!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(service||"")||!/^[a-f0-9]{64}$/.test(key||""))return denied("unavailable",503);
  try {
    const remote=await fetch(service+path,{cache:"no-store",redirect:"error",credentials:"omit",headers:{"Authorization":"Bearer "+key,"x-lts-replay-fixture":visitor},signal:AbortSignal.timeout(2000)});
    if(remote.status===403)return denied("unauthorized",403);
    if(remote.status===400)return denied("invalid-request",400);
    if(remote.status!==200)return denied("unavailable",503);
    return Response.json(transform(await remote.json()),{headers});
  }catch{return denied("unavailable",503);}
}
export async function GET(req) {
  if(!isPrivateReplay(req))return unavailable();
  if(!cookie(req))return denied("unauthorized",403);
  const q=parseQuery(new URL(req.url).searchParams);
  if(!q)return denied("invalid-request",400);
  return relay(req,"/history?"+new URLSearchParams(q),x=>checkProjection(x,q));
}
export async function GETFixtures(req) {
  if(!isPrivateReplay(req))return unavailable();
  if(!cookie(req))return denied("unauthorized",403);
  if(new URL(req.url).searchParams.size!==0)return denied("invalid-request",400);
  return relay(req,"/fixtures",x=>{
    if(x?.realm!=="separate-fixtures-only")throw Error("unsupported fixture realm");
    return {realm:x.realm,policy:numerical(x.policy),accounting:accounting(x.accounting),officialPoints:null};
  });
}
