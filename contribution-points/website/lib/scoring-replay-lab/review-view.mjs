import {randomBytes} from "node:crypto";
import {reviewEnabled} from "./review-transport.mjs";
import {privateHeaders,unavailable} from "./transport.mjs";

const base="/contributions/scoring-replay-lab/review", client=base+"/client";
const styles=`
:root{color-scheme:light;--text:#142635;--ink:#132a3c;--sub:#41566a;--blue:#184f84;--edge:#bfccd6;--surface:#fff;--wash:#edf4f8;--warn:#7c4514;--teal:#16554a}
*{box-sizing:border-box}body{margin:0;font:16px/1.53 system-ui,sans-serif;color:var(--text);background:var(--wash)}
a{color:var(--blue)}a:focus-visible,button:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #c76b13;outline-offset:3px}
.banner{background:var(--ink);color:#fff;padding:.7rem 1rem;font-weight:650;letter-spacing:.03em}
main{width:min(70rem,100%);margin:0 auto;padding:1.75rem clamp(1rem,4vw,2.4rem) 2.8rem}
nav{display:flex;flex-wrap:wrap;gap:.45rem 1rem;margin:0 0 1.5rem}.eyebrow{font-size:.87rem;font-weight:700;color:var(--blue);text-transform:uppercase;letter-spacing:.06em}
h1,h2,h3{line-height:1.14}h1{font-size:clamp(2rem,4.7vw,3rem);margin:.3rem 0}h2{font-size:1.4rem}
p{max-width:76ch}.intro{color:var(--sub);margin:.5rem 0 1rem}
.notice{padding:.75rem 1rem;background:#fff2dc;border:1px solid #d5ab73;color:#59320e;border-radius:.55rem;margin:1.3rem 0}
#query,#simulator{background:var(--surface);border:1px solid var(--edge);border-radius:.7rem;padding:1rem;margin:1.25rem 0}
.controls{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:.65rem}
label{display:flex;flex-direction:column;gap:.25rem;font-weight:650;font-size:.95rem}input,select{width:100%;border:1px solid #8294a0;border-radius:.35rem;padding:.53rem;background:#fff;color:inherit;font:inherit}
button{border:0;border-radius:.38rem;background:var(--blue);color:#fff;padding:.6rem .8rem;font:inherit;font-weight:650;cursor:pointer;min-height:44px}
button[disabled]{opacity:.6;cursor:not-allowed}.actions{display:flex;flex-wrap:wrap;gap:.45rem;margin-top:.7rem}
.secondary{background:#e2eef7;color:#154674;border:1px solid #9db5c8}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr));gap:.8rem}
article,li.event{background:white;border:1px solid var(--edge);padding:.9rem;border-radius:.55rem;margin:.5rem 0;overflow-wrap:anywhere;min-width:0}
article h3{margin:.05rem 0}.card-kind{font-size:.8rem;font-weight:700;letter-spacing:.06em;color:var(--teal);text-transform:uppercase}
dl{display:grid;grid-template-columns:1fr 1.35fr;gap:.15rem .5rem}dt,dd{margin:0;padding:.22rem 0;border-bottom:1px solid #d9e3eb}dt{font-weight:600}
ul{padding-left:1rem}.entries{list-style:none;padding:0}.tag{display:inline-block;margin:.18rem .3rem .18rem 0;border:1px solid #aac2d0;padding:.2rem .4rem;border-radius:.25rem;background:#eff6f8}
.notice,.event,details,p.status{overflow-wrap:anywhere}.subtle{font-size:.9rem;color:var(--sub)}
.sim-results .exact{font-size:1.3rem;color:var(--teal);font-weight:650}
@media(max-width:415px){main{padding-top:1.1rem}nav{gap:.65rem}.actions button{width:100%}}
`;

export function GET(req){
  if(!reviewEnabled(req))return unavailable();
  const nonce=randomBytes(18).toString("base64"),policy=`default-src 'none'; script-src 'nonce-${nonce}' 'self'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`;
  const allowArchive=process.env.LTS_PRIVATE_HISTORY_ONLY==="1",hist=allowArchive?'<a href="/contributions/scoring-replay-lab">Historical replay</a>':'';
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Contribution review | Left to Solve</title><style nonce="${nonce}">${styles}</style></head>
  <body><div class="banner">Left to Solve · Private engineering review</div><main>
  <nav aria-label="Review navigation"><a href="#histories">Contributor history</a><a href="#simulator">Policy simulator</a>
    <a href="/contributions/scoring-replay-lab/lifecycle">Math and correction walkthrough</a>${hist}</nav>
  <div class="eyebrow">Fictional methods, real engine paths</div><h1>Review contribution histories</h1>
  <p class="intro">Explore a coherent authorized cut, including contributors with unpriced work and past role assertions that no longer establish a current role.</p>
  <div class="notice"><strong>No official awards were issued.</strong> Role evidence is distinct from economic ownership. Old copies may become stale.</div>
  <section id="histories"><h2>Scope and participant</h2><form id="query"><div class="controls">
    <label>Scope<input name="scope" autocomplete="off"></label>
    <label>Immutable participant ID<input name="participant" autocomplete="off"></label>
    <label>Display alias<input name="alias" autocomplete="off"></label>
    <label>Alias channel<select name="channel"><option value="">All attested channels</option><option value="forge">Forge</option><option value="chat">Chat</option></select></label>
    <label>Historical alias revision (optional)<input name="revision" inputmode="numeric" autocomplete="off"></label>
    <label>Membership<select name="mode"><option value="current-membership">Current roles and allocation history</option><option value="all-assertions">Include superseded role history</option></select></label>
    <label>Contribution ID<input name="work" autocomplete="off"></label>
    <label>View<select name="view"><option value="works">Contributions and progress</option><option value="roles">Role assertions and corrections</option><option value="journal">Accounting decisions</option><option value="movements">Exact movement history</option></select></label>
    <label>Rows per page<select name="limit"><option value="10">10</option><option value="20">20</option><option value="5">5</option><option value="1">1</option></select></label>
  </div><div class="actions"><button type="submit">Read authorized history</button>
    <button class="secondary" type="button" id="next" hidden>Read next page</button></div></form>
  <p id="status" role="status" aria-live="polite">Select a scope or participant to begin.</p><div id="result"></div></section>
  <section id="simulator"><h2>Proposed policy simulator</h2>
  <p class="intro">Compare named policies on the same fictional evidence. These calculations are not bookings, rates or currency conversions.</p>
  <label>Scenario<select id="sim-option"><option value="progress">Partial progress and duplicate support</option><option value="rounding">Fractional entitlement and rounding</option><option value="exceptional">Exceptional anchor and evidence limits</option></select></label>
  <div class="actions"><button type="button" id="sim-run">Compare fictional policies</button></div>
  <p id="sim-status" role="status" aria-live="polite">Nothing calculated yet.</p><div id="sim-result" class="cards sim-results"></div></section>
  </main><script nonce="${nonce}" src="${client}" defer></script></body></html>`,{headers:{...privateHeaders,
    "Content-Type":"text/html; charset=utf-8","Content-Security-Policy":policy}});
}
const js=String.raw`
const form=document.querySelector("#query"),status=document.querySelector("#status"),results=document.querySelector("#result"),next=document.querySelector("#next");
const sim=document.querySelector("#sim-option"),simButton=document.querySelector("#sim-run"),simStatus=document.querySelector("#sim-status"),simResult=document.querySelector("#sim-result");
const api="/api/scoring-replay-lab/review";
const allowed=["scope","participant","alias","channel","revision","mode","work","view","limit"];
const pretty=s=>String(s??"").replace(/-/g," ").replace(/_/g," ");
const amount=a=>a===null?"Not currently authorized":a&&Object.keys(a).length?Object.entries(a).map(([p,n])=>p+" : "+n).join("; "):"No recorded amount";
const frac=x=>x.d==="1"?x.n:x.n+"/"+x.d;
const text=(tag,s,where,cls)=>{const e=document.createElement(tag);e.textContent=s;if(cls)e.className=cls;where.append(e);return e;};
const makeButton=(label,here,task)=>{const b=text("button",label,here,"secondary");b.type="button";b.addEventListener("click",task);return b;};
const init=new URLSearchParams(location.search);
for(const k of allowed){if(init.has(k))form.elements.namedItem(k).value=init.get(k);}
let generation=0,controller=null,cursor=null,last=null;
function parameters(){
 const p=new URLSearchParams();
 for(const [k,v] of new FormData(form)) if(typeof v==="string"&&v.trim())p.set(k,v.trim());
 return p;
}
function drill(row,v){
 form.elements.scope.value=row.scope;form.elements.work.value=row.work;form.elements.view.value=v;read(false);
}
function states(row,article){
 const d=document.createElement("dl");article.append(d);
 for(const [label,s] of [["Mathematical support",row.mathematicalSupport],["Recognition",row.recognitionStatus],["Valuation",row.valuationStatus],
    ["Allocation",row.allocationStatus],["Accounting",row.accountingStatus],["Publication",row.publicationStatus]]){
  text("dt",label,d);text("dd",pretty(s),d);
 }
}
function renderWork(r,root){
 const article=document.createElement("article");root.append(article);article.dataset.work=r.work;
 text("p",r.category+" · "+pretty(r.recognitionStatus),article,"card-kind");
 text("h3",r.work,article);text("p","Scope: "+r.scope,article,"subtle");
 states(r,article);
 const support=document.createElement("div");article.append(support);
 for(const [k,label] of [["supported","supported"],["unsupported","not certified"],["unresolved","unresolved"]])
   for(const a of r.support[k]) text("span",(r.support.labels[a]??a.slice(0,12))+" · "+label,support,"tag");
 for(const [label,a] of [["Historical allocation",r.economic.historical],["Last recorded allocation",r.economic.actual],["Current authorized allocation",r.economic.authorizedCurrent]]){
  const p=text("p",label+": ",article);text("strong",amount(a),p);
 }
 if(r.reaffirmationRequired)text("p","Recovered mathematical support does not revive held economic authority.",article);
 if(r.economic.calculation){
   const q=r.economic.calculation;text("p","Booked amount, original → current: "+frac(q.before)+" → "+frac(q.after)+"; change "+frac(q.delta)+" ("+q.unit+"). This is not the measured mathematical baseline.",article);
 }
 if(r.effectEntitlements?.length){
   text("h4","Independently separable current effect allocations",article);
   for(const t of r.effectEntitlements)text("p",(r.support.labels[t.atom]??t.atom.slice(0,12))+": "+pretty(t.status)+" · "+amount(t.current),article);
 }
 if(r.contributors.length)text("h4","Current factual roles",article);
 for(const c of r.contributors)text("p",c.participant+" · "+pretty(c.role),article,"subtle");
 if(r.disputedRoles.length)text("h4","Disputed role assertions",article);
 for(const c of r.disputedRoles)text("p",c.participant+" · "+pretty(c.role)+" · unresolved",article,"subtle");
 if(r.historicalRoleEvidence&&!r.contributors.length&&!r.disputedRoles.length)text("p","A past role is retained; no matching role is current.",article);
 if(r.routes.length){
   const d=document.createElement("details");article.append(d);text("summary","Explore exact proof routes",d);
   for(const route of r.routes)text("p",route.id+" · "+pretty(route.status)+" · "+route.atoms.map(a=>r.support.labels[a]??a.slice(0,12)).join(", "),d);
 }
 const group=document.createElement("div");group.className="actions";article.append(group);
 makeButton("Contribution details",group,()=>drill(r,"works"));
 makeButton("Role history",group,()=>drill(r,"roles"));
 makeButton("Ledger decisions",group,()=>drill(r,"journal"));
 makeButton("Movement history",group,()=>drill(r,"movements"));
}
function renderEntry(e,root,kind){
 const li=text("li","",root,"event");
 li.dataset.entry=String(e.seq)+":"+String(e.leg);
 if(kind==="movements"){
  text("strong",e.minor+" fictional units · "+e.participant,li);text("br","",li);
  text("span",e.command+" · accounting sequence "+e.seq+", leg "+e.leg,li,"subtle");return;
 }
 text("strong",pretty(e.action),li);
 if(e.claim)text("p","Assertion: "+e.claim.participant+" · "+pretty(e.claim.role),li);
 if(e.previous)text("p","Earlier assertion: "+e.previous.participant+" · "+pretty(e.previous.role),li);
 const seq=kind==="roles"?(e.recordedAccounting?"original ledger sequence "+e.recordedAccounting:"role revision "+e.seq):"accounting sequence "+e.seq;
 text("p",(e.command??"")+" · "+seq,li,"subtle");
 if(e.evidence){const d=document.createElement("details");li.append(d);text("summary","Exact role decision evidence",d);text("code",e.evidence,d);}
}
async function read(append){
 const p=parameters(),query=p.toString(),base=append&&last!==null&&last.query===query?last:null;
 if(append&&!base)return;
 if(base&&cursor)p.set("cursor",cursor);
 const call=++generation;
 controller?.abort();controller=new AbortController();
 next.hidden=true;
 if(!append){results.replaceChildren();cursor=null;last=null;}
 status.textContent="Reading exact authorized history…";
 try{
  const http=await fetch(api+"?"+p,{cache:"no-store",signal:controller.signal});
  const data=await http.json();
  if(call!==generation)return;
  if(data.status!=="current"){
    results.replaceChildren();last=null;cursor=null;
    const label={"identity-unresolved":"Unknown or unavailable identity.","identity-ambiguous":"Ambiguous identity. Refine the exact channel or past revision.",
     "stale-cursor":"Authorization changed. Read the latest cut to continue.","authority-unavailable":"Current authority is incomplete. No stale records were shown.",
     "projection-lag":"A change is committed but not yet reconciled for display.","record-not-available":"This contribution is not currently available in that scope.",
     "unauthorized":"This local fictional session is not authorized.","invalid-request":"Choose an exact scope or participant. Detail views require a scope and contribution ID."}[data.status];
    status.textContent=label??"No current authorized result: "+pretty(data.status)+".";return;
  }
  if(base&&(data.publicationCut!==base.cut||data.roleCut!==base.roleCut))throw Error("combined cut changed");
  if(!base){const now=text("p","Accounting cut: "+data.publicationCut+(data.roleCut?" · Role cut: "+data.roleCut:""),results,"subtle");
    now.dataset.accountingCut=data.publicationCut;
    if(data.aliasRevision!==null)text("p","Alias resolved only at attested directory revision "+data.aliasRevision+".",results,"subtle");}
  let list=results.querySelector("#rows");
  if(!list){list=document.createElement(data.view==="works"?"div":"ol");list.id="rows";list.className=data.view==="works"?"cards":"entries";results.append(list);}
  for(const row of data.records)(data.view==="works"?renderWork(row,list):renderEntry(row,list,data.view));
  status.textContent=data.records.length?
    (data.completeAuthorizedScope?"Complete authorized scope at this cut.":"Authorized page loaded; more records are available."):
    "No matches in this authorized scope. This is not a lifetime conclusion.";
  cursor=data.cursor;next.hidden=cursor===null;last={cut:data.publicationCut,roleCut:data.roleCut,query};
 }catch(e){if(call!==generation)return;results.replaceChildren();last=null;cursor=null;status.textContent="Unable to read one coherent authorized cut.";}
}
form.addEventListener("submit",e=>{e.preventDefault();read(false);});
form.addEventListener("input",()=>{++generation;controller?.abort();cursor=null;last=null;results.replaceChildren();next.hidden=true;status.textContent="Selection changed. Read the newly selected scope."});
form.addEventListener("change",()=>{++generation;controller?.abort();cursor=null;last=null;results.replaceChildren();next.hidden=true;status.textContent="Selection changed. Read the newly selected scope."});
next.addEventListener("click",()=>read(true));
let simGeneration=0;
sim.addEventListener("change",()=>{++simGeneration;simResult.replaceChildren();simStatus.textContent="Scenario changed. Run comparison."});
simButton.addEventListener("click",async()=>{
 const call=++simGeneration;
 simStatus.textContent="Calculating with the isolated scorer…";simResult.replaceChildren();
 try{
  const r=await fetch(api+"/simulate?"+new URLSearchParams({scenario:sim.value}),{cache:"no-store"});
  const data=await r.json();if(call!==simGeneration)return;
  if(data.status!=="bounded-proposal"||data.posting!==false||data.officialPoints!==null){
   simStatus.textContent="No simulation currently authorized.";return;
  }
  simStatus.textContent=data.note;
  for(const item of data.results){
   const a=document.createElement("article");simResult.append(a);
   text("h3",item.label,a);
   if(item.status==="unpriced"){text("p","Unpriced · "+pretty(item.reason),a);continue;}
   text("p",frac(item.exact.delta)+" fictional units",a,"exact");
   text("p","Exact amount on "+item.unit+". "+item.count+" verified input coordinates in the resulting comparison.",a,"subtle");
   for(const [key,name] of [["exact","Exact fractional entitlements"],["carry","Whole units and attributable carry"],
      ["largestRemainder","Largest remainder"],["divisor","House-monotone divisor challenger"]]){
    const d=document.createElement("details");a.append(d);text("summary",name,d);
    const v=item.allocation[key];
    if(!v?.rows){text("p","Not applicable at this exact budget.",d);continue;}
    for(const z of v.rows)text("p",z.person+" : "+(z.entitlement?frac(z.entitlement):z.whole)+(z.residual?" plus "+frac(z.residual)+" carried":""),d);
   }
  }
 }catch{if(call===simGeneration)simStatus.textContent="The fictional comparison could not be read.";}
});
document.documentElement.dataset.reviewReady="yes";
`;
export function CLIENT(req){
  if(!reviewEnabled(req))return unavailable();
  return new Response(js,{headers:{...privateHeaders,"Content-Type":"text/javascript; charset=utf-8","X-Content-Type-Options":"nosniff"}});
}
