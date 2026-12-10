import {isPrivateReplay,privateHeaders,unavailable} from "./transport.mjs";

const hex=/^[a-f0-9]{64}$/, identifier=/^fixture:[a-z0-9][a-z0-9_.:-]{0,135}$/,
  alias=/^[A-Za-z0-9._-]{1,60}$/, token=/^[A-Za-z0-9._-]{1,2048}$/;
const keys=new Set(["scope","participant","alias","channel","cursor","limit","work"]);
const terminal=new Set(["scope-unavailable","record-not-available","index-incomplete","authority-unavailable","identity-unresolved",
  "identity-ambiguous","invalid-request","unauthorized","projection-lag","bound-exceeded","stale-cursor","unavailable","withdrawn"]);
const success=new Set(["current","complete"]);
const safe=(v,m=200)=>typeof v==="string"&&v.length>0&&v.length<=m&&!/[\x00-\x1f\x7f]/.test(v);
const amount=a=>typeof a==="string"&&/^(0|[1-9][0-9]{0,18})$/.test(a);
const state=s=>typeof s==="string"&&/^[a-z][a-z0-9 _-]{0,69}$/i.test(s);
// Friendly labels for exact fixture proposition IDs. These never decide support
// or value; every row's current partition comes from the actual PostgreSQL read.
const effectNames=Object.freeze({
  "06fa306ec487ea731a8ab4ea27cc6f6d160be26e20f109198a9ba0db3153bf0a":"X",
  "336e6aa01ee793f6641922dcdffc5fae5f20c0b8870b34179387ebc24ea92e19":"Y",
  "85a30018444a57082c7fad93a1375d9348ad36b55f03650eb8267965289bebbb":"Z (dependent)",
});
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o&&typeof o==="object"&&!Array.isArray(o);
const blank=(status,code=200)=>Response.json({status,records:[],cursor:null,officialPoints:null,posting:false},
  {status:code,headers:privateHeaders});

export function isLifecycle(req) {
  return process.env.LTS_PRIVATE_PARTIAL_LIFECYCLE==="1"&&isPrivateReplay(req);
}

export function parseSelector(p) {
  if([...p.keys()].some(k=>!keys.has(k)||p.getAll(k).length!==1))return null;
  const scope=p.get("scope"),participant=p.get("participant"),label=p.get("alias"),channel=p.get("channel"),
    work=p.get("work"),cursor=p.get("cursor"),limit=p.get("limit")??"10";
  if((!scope&&!participant&&!label)||(scope!==null&&!identifier.test(scope))||
    (participant!==null&&(!identifier.test(participant)||label!==null||channel!==null))||
    (label!==null&&!alias.test(label))||(channel!==null&&(!label||!["forge","chat"].includes(channel)))||
    (work!==null&&(!identifier.test(work)||!scope||cursor!==null))||
    (cursor!==null&&!token.test(cursor))||!/^([1-9]|1\d|20)$/.test(limit))return null;
  return {scope,participant,alias:label,channel,work,cursor,limit:+limit};
}

function visitor(h) {
  const values=(h.get("cookie")||"").split(";").map(s=>s.trim()).filter(s=>s.startsWith("lts_partial_lifecycle="));
  const value=values.length===1?values[0].slice("lts_partial_lifecycle=".length):"";
  return hex.test(value)?value:null;
}

export function responseShape(body,q) {
  // The trusted application service is an authenticated transport delegate, never a
  // source of new mathematical, economic or viewer authority.
  if(!plain(body)||!Array.isArray(body.records)||body.records.length>q.limit||!success.has(body.status)&&!terminal.has(body.status))
    throw Error("unbound projection");
  const out={status:body.status,identity:null,scope:null,records:[],cursor:null,accountingWatermark:null,
    projectionWatermark:null,publicationCut:null,officialPoints:null,posting:false};
  if(!success.has(body.status)) {
    if(body.records.length||body.cursor!==null&&body.cursor!==undefined)throw Error("noncurrent rows");
    return out;
  }
  if(body.posting!==false||body.officialPoints!==null||body.scope!==q.scope||body.work!==q.work||(body.identity!==null&&!identifier.test(body.identity??""))||
    (q.participant&&q.participant!==body.identity)||(q.alias&&body.identity===null)||
    (body.cursor!==null&&!token.test(body.cursor??""))||!safe(body.publicationCut,256)||
    !Number.isSafeInteger(body.accountingWatermark)||body.accountingWatermark<0||
    !Number.isSafeInteger(body.projectionWatermark)||body.projectionWatermark<0||
    body.projectionWatermark>body.accountingWatermark)throw Error("selector or cut not bound");
  if (body.accountingWatermark!==body.projectionWatermark) throw Error("incoherent current projection");
  const seen=new Set();
  for(const row of body.records) {
    if(!plain(row)||!identifier.test(row.work??"")||seen.has(row.work)||
      !/^[A-F][0-9]{2}$/.test(row.category??"")||!safe(row.head,256)||(q.work&&row.work!==q.work)||
      row.posting!==false||row.officialPoints!==null||!identifier.test(row.scope??"")||
      (q.scope&&q.scope!=="fixture:partial-domain"&&row.scope!==q.scope)||!identifier.test(row.originalCommand??"")||!hex.test(row.source??"")||
      typeof row.reaffirmationRequired!=="boolean"||!plain(row.support)||!plain(row.economic)||!Array.isArray(row.contributors)||row.contributors.length>128)
      throw Error("malformed record");
    seen.add(row.work);
    const support={};
    for(const k of ["reserved","supported","unsupported","unresolved"]) {
      const o=row.support[k];
      if(!Array.isArray(o)||o.length>1024||o.some(x=>!safe(x,140))||new Set(o).size!==o.length)throw Error("invalid coverage");
      support[k]=o;
    }
    const partition=[...support.supported,...support.unsupported,...support.unresolved];
    if(new Set(partition).size!==partition.length||partition.length!==support.reserved.length||
      partition.some(x=>!support.reserved.includes(x)))throw Error("non-partitioning coverage");
    const digest=row.support.coverage_digest??null;
    if(digest!==null&&!hex.test(digest))throw Error("bad support binding");
    support.coverage_digest=digest;
    support.labels=Object.fromEntries(support.reserved.filter(x=>own(effectNames,x)).map(x=>[x,effectNames[x]]));
    const result={work:row.work,scope:row.scope,category:row.category,head:row.head,originalCommand:row.originalCommand,source:row.source,support,reaffirmationRequired:row.reaffirmationRequired,contributors:[]};
    for(const k of ["mathematicalSupport","recognitionStatus","valuationStatus","allocationStatus","accountingStatus","publicationStatus"]){
      if(!state(row[k]))throw Error("unsupported disposition");
      result[k]=row[k];
    }
    function checkedRoles(roles){
      if(!Array.isArray(roles)||roles.length>128)throw Error("bounded exact factual roles");
      return roles.map(c=>{
        if(!plain(c)||!identifier.test(c.participant??"")||!state(c.role)||
          !hex.test(c.evidence??"")||!Array.isArray(c.atoms)||c.atoms.length>1024||new Set(c.atoms).size!==c.atoms.length||
          c.atoms.some(x=>!support.reserved.includes(x)))throw Error("unsupported role");
        if(body.identity&&body.identity!==c.participant)throw Error("unbound contributor");
        return {participant:c.participant,role:c.role,evidence:c.evidence,atoms:c.atoms};
      });
    }
    result.contributors=checkedRoles(row.contributors);
    result.disputedRoles=checkedRoles(row.disputedRoles??[]);
    result.historicalRoleEvidence=row.historicalRoleEvidence===true;
    function allocations(a){
      if(a===null)return null;
      if(!plain(a)||Object.keys(a).length>128)throw Error("bad scoped amount");
      return Object.fromEntries(Object.entries(a).map(([p,v])=>{
        if(!identifier.test(p)||!amount(v)||(body.identity&&body.identity!==p))throw Error("bad beneficiary");
        return [p,v];
      }));
    }
    result.economic={};
    for(const k of ["historical","actual","authorizedCurrent"]){
      if(!own(row.economic,k))throw Error("missing economy disposition");
      result.economic[k]=allocations(row.economic[k]);
    }
    if(body.identity&&!result.contributors.length&&!result.disputedRoles.length&&
      !(q.mode==="all-assertions"&&result.historicalRoleEvidence)&&
      ![result.economic.historical,result.economic.actual,result.economic.authorizedCurrent].some(x=>x&&own(x,body.identity))&&
      !(Array.isArray(row.movementHistory)&&row.movementHistory.some(m=>m?.participant===body.identity)))
      throw Error("record lacks matching role and allocation");
    for(const k of ["policy","comparison","regime"]){
      const v=row.economic[k]??null;
      if(v!==null&&!safe(v,256))throw Error("bad economic pin");
      result.economic[k]=v;
    }
    const ee=row.effectEntitlements??[];
    if(!Array.isArray(ee)||ee.length>128)throw Error("bad separate entitlements");
    result.effectEntitlements=ee.map(t=>{
      if(!plain(t)||!support.reserved.includes(t.atom??"")||!state(t.status)||t.lastDecision!==null&&!identifier.test(t.lastDecision??""))
        throw Error("bad separate entitlement row");
      return {atom:t.atom,status:t.status,historical:allocations(t.historical),current:allocations(t.current),lastDecision:t.lastDecision};
    });
    const valued=row.economic.valued??null;
    if(valued!==null&&(!Array.isArray(valued)||valued.length>1024||new Set(valued).size!==valued.length||
      valued.some(x=>!support.reserved.includes(x))))throw Error("bad valued coverage");
    result.economic.valued=valued;
    const calc=body.identity||result.economic.authorizedCurrent===null?null:row.calculation??null;
    if(calc!==null&&(!plain(calc)||!safe(calc.unit,100)||!["before","after","delta"].every(k=>
      plain(calc[k])&&/^-?(0|[1-9][0-9]{0,30})$/.test(calc[k].n??"")&&/^[1-9][0-9]{0,30}$/.test(calc[k].d??""))))
      throw Error("bad exact calculation");
    result.economic.calculation=calc===null?null:{unit:calc.unit,...Object.fromEntries(["before","after","delta"].map(k=>[k,{n:String(calc[k].n),d:String(calc[k].d)}]))};
    const journal=row.journal??[];
    if(!Array.isArray(journal)||journal.length>128||journal.some(e=>!plain(e)||!safe(e.action,80)||!safe(e.command,180)||!Number.isSafeInteger(e.watermark)||e.watermark<0))
      throw Error("bad journal lineage");
    result.journalWindow=row.journalWindow??null;
    if(result.journalWindow!==null&&(!Number.isSafeInteger(result.journalWindow)||result.journalWindow<journal.length))throw Error("bad journal display bound");
    result.journal=journal.map(e=>({action:e.action,command:e.command,watermark:e.watermark}));
    const movement=row.movementHistory??[];
    if(!Array.isArray(movement)||movement.length>256||movement.some(m=>!plain(m)||!safe(m.command,180)||!identifier.test(m.participant??"")||
      (body.identity&&body.identity!==m.participant)||(m.atom!==null&&!support.reserved.includes(m.atom))||
      typeof m.minor!=="string"||!/^(-?[1-9][0-9]{0,18})$/.test(m.minor)))throw Error("bad movement display");
    result.movements=movement.map(m=>({command:m.command,participant:m.participant,atom:m.atom,minor:m.minor}));
    const routes=row.routes??[];
    if(!Array.isArray(routes)||routes.length>128||routes.some(r=>!plain(r)||!safe(r.id,150)||!state(r.status)||!hex.test(r.seal??"")||
      !Array.isArray(r.atoms)||r.atoms.length>1024||r.atoms.some(x=>!support.reserved.includes(x))))throw Error("bad route");
    result.routes=routes.map(r=>({id:r.id,status:r.status,seal:r.seal,atoms:r.atoms}));
    out.records.push(result);
  }
  return {...out,identity:body.identity,scope:body.scope,cursor:body.cursor,publicationCut:body.publicationCut,
    accountingWatermark:body.accountingWatermark,projectionWatermark:body.projectionWatermark};
}

export async function GET(req) {
  if(!isLifecycle(req))return unavailable();
  const who=visitor(req.headers), parsed=parseSelector(new URL(req.url).searchParams);
  if(!who)return blank("unauthorized",403);
  if(!parsed)return blank("invalid-request",400);
  const target=process.env.LTS_PARTIAL_SERVICE_ORIGIN,key=process.env.LTS_PARTIAL_SERVICE_CAPABILITY;
  if(!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(target||"")||!hex.test(key||"")||
    [process.env.LTS_REPLAY_SERVICE_CAPABILITY,process.env.LTS_CURRENT_LEDGER_SERVICE_CAPABILITY].includes(key))
    return blank("unavailable",503);
  try{
    const reply=await fetch(target+"/lifecycle?"+new URLSearchParams(Object.entries(parsed).filter(([,v])=>v!==null)),{
      headers:{authorization:"Bearer "+key,"x-lts-partial-session":who},
      cache:"no-store",redirect:"error",credentials:"omit",signal:AbortSignal.timeout(6000),
    });
    if(reply.status===403)return blank("unauthorized",403);
    if(reply.status===400)return blank("invalid-request",400);
    if(reply.status!==200)return blank("unavailable",503);
    const bytes=await reply.text();
    if(bytes.length>1000000)throw Error("service limit");
    return Response.json(responseShape(JSON.parse(bytes),parsed),{headers:privateHeaders});
  }catch{return blank("unavailable",503);}
}
