export const browserCode=String.raw`
'use strict';
const view=JSON.parse(document.body.dataset.view), result=document.querySelector('#results'), status=document.querySelector('#status');
const next=document.querySelector('#next'), first=document.querySelector('#first'), check=document.querySelector('#refresh');
const skip=document.querySelector('.skip'),main=document.querySelector('main');
// Keep the first content-bypass control reachable even when desktop WebKit's
// default link-navigation preference skips ordinary links. Never trap focus.
let initialTab=true;
addEventListener('keydown',e=>{
 if(e.key!=='Tab'||!initialTab)return;
 initialTab=false;
 if(!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&document.activeElement===document.body){e.preventDefault();skip.focus();}
});
skip.addEventListener('click',()=>main.focus());
const create=(name,parent,body,cls)=>{const e=document.createElement(name);if(body!==undefined)e.textContent=body;if(cls)e.className=cls;parent.append(e);return e;};
const linkTo=(parent,to,label)=>{const a=create('a',parent,label);a.href=root+to;return a;};
const say=s=>{if(status.textContent!==s)status.textContent=s;};
const pretty=s=>String(s??'').replace(/-/g,' ');
const workTitles={'fixture:partial-x-y':'Independent partial results','fixture:partial-z':'Dependent follow-on result'};
function title(w){return workTitles[w]??(/^fixture:history-row-\d{3}$/.test(w)?'Unpriced example '+(Number(w.slice(-3))+1):'Contribution');}
function flags(v,row){create('span',v,row,'pill');}
function amount(a){if(a===null)return null;if(!a||Object.keys(a).length===0)return 'No recorded amount';return Object.entries(a).map(([k,n])=>caption(k)+' '+n).join(' · ');}
function state(parent,item){
  const a=create('article',parent);a.dataset.type=title(item.work);
  create('h3',a,title(item.work));
  if(item.recognitionStatus==='recognized-supported-effects')flags(a,'Verified effect');
  else create('span',a,'Recognition pending or withheld','pill hold');
  if(item.category)create('p',a,'Category '+item.category+' describes the type of contribution. It does not set a price.','caption');
  for(const [k,text] of [['supported','supported'],['unsupported','not certified'],['unresolved','unresolved']]){
   for(const id of item.support[k]??[]){
    const subject=item.support.labels?.[id]??'This effect';
    create('span',a,subject+' · '+text,k==='supported'?'pill':'pill hold');
   }
  }
  if(item.contributors.length||item.disputedRoles.length){
   const roles=create('ul',a,undefined,'bullet');
   for(const x of item.contributors){const li=create('li',roles);const key=x.participant.replace(/^fixture:/,'');
    if(Object.hasOwn(people,key))linkTo(li,'/contributors/'+key,caption(x.participant));else create('strong',li,caption(x.participant));
    create('span',li,': '+pretty(x.role));}
   for(const x of item.disputedRoles)create('li',roles,caption(x.participant)+': '+pretty(x.role)+' (unresolved assertion)');
  }
  if(item.historicalRoleEvidence&&!item.contributors.length)create('p',a,'An earlier role is recorded. It does not establish a current role.');
  if(item.valuationStatus==='unpriced')create('p',a,'Verified but unpriced in this view. This is not a zero valuation.');
  else {
   const label=amount(item.economic.authorizedCurrent), hist=amount(item.economic.historical);
   create('p',a,label===null?'Current fictional value withheld.':'Current authorized fictional allocation: '+label+'.');
   if(item.valuationStatus==='counterfactual-held')create('p',a,'Valuation pending. The earlier calculation is not authorized now.','caption');
   if(hist!=='No recorded amount'&&hist!==null)create('p',a,'Earlier recorded fictional allocation: '+hist+'. It is not a current or earned balance.','caption');
   if(item.reaffirmationRequired)create('p',a,'Renewed evidence does not restore an earlier approval. A separate decision is needed.');
  }
  if(item.economic.calculation){
   const {before,after,delta}=item.economic.calculation;
   const showing=[before,after,delta].map(v=>exactText(v.n+'/'+v.d));
   if(showing.every(v=>v!==null))create('p',a,'Fictional accounting comparison: '+showing[0]+' → '+showing[1]+' (change '+showing[2]+'). This is not a mathematical measurement.','caption');
  }
  if(view.kind==='problem'&&item.work==='fixture:partial-x-y')linkTo(a,'/problems/partial-progress/independent-results','Open independent partial results');
  if(item.journal?.length&&['problem','problem-detail'].includes(view.kind)){
   const detail=create('details',a);create('summary',detail,'How this fictional allocation changed');
   const list=create('ol',detail);for(const x of item.journal)create('li',list,pretty(x.action));
   create('p',detail,'This is a bounded history for this work, not an earned balance.','caption');
  }
}
function roleEvent(parent,row){
 const a=create('article',parent);create('h3',a,({'ledger-role-assertion':'Recorded role','assert':'Role added','supersede':'Role corrected','dispute':'Role disputed'})[row.action]??'Role event');
 if(row.previous)create('p',a,'Earlier assertion: '+caption(row.previous.participant)+' · '+pretty(row.previous.role));
 if(row.claim)create('p',a,'Assertion: '+caption(row.claim.participant)+' · '+pretty(row.claim.role));
 create('p',a,'This assertion describes work performed, not award ownership.','caption');
}
let controller=null,pending=false,serial=0,pageCursor=null,newCursor=null,rendered=null,paused=false;
const clear=(message)=>{result.replaceChildren();say(message);newCursor=null;if(next)next.hidden=true;rendered=null;};
function draw(data){
 if(data.status!=='current'){clear(explainRead(data));if(first)first.hidden=pageCursor===null;return;}
 if(data.officialPoints!==null||data.posting!==false||!Array.isArray(data.records)){clear(problems.unavailable);return;}
 const serialized=JSON.stringify([data.publicationCut,data.roleCut,data.records]);
 if(serialized!==rendered){
   const contents=document.createDocumentFragment();
   for(const row of data.records)(view.kind==='changes'?roleEvent:state)(contents,row);
   result.replaceChildren(contents);rendered=serialized;
 }
 say(explainRead(data));newCursor=data.cursor;
 next.hidden=!newCursor;first.hidden=pageCursor===null;
}
async function read(which=pageCursor,requested=false){
 if(!view.params||paused||!requested&&pending)return;
 const target=new URLSearchParams(view.params);if(which)target.set('cursor',which);
 const ours=++serial;controller?.abort();controller=new AbortController();pending=true;
 if(which!==pageCursor)clear('Checking this page…');
 pageCursor=which;
 const timeout=setTimeout(()=>{if(ours===serial)controller?.abort();},8000);
 try{
   const reply=await fetch('/api/scoring-replay-lab/review?'+target,{cache:'no-store',credentials:'same-origin',signal:controller.signal});
   const data=await reply.json();if(ours!==serial||paused)return;
   draw(data);
 }catch{if(ours===serial&&!paused)clear(problems.unavailable);}
 finally{clearTimeout(timeout);if(ours===serial)pending=false;}
}
if(view.params){
 next.addEventListener('click',()=>newCursor&&read(newCursor,true));first.addEventListener('click',()=>read(null,true));check.addEventListener('click',()=>read(pageCursor,true));
 const suspend=()=>{paused=true;++serial;controller?.abort();pending=false;clear('Current view needs to be checked again.');};
 addEventListener('pagehide',suspend);
 addEventListener('pageshow',e=>{if(e.persisted){paused=false;read(pageCursor,true);}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else{paused=false;read(pageCursor,true);}});
 read(null,true);
 setInterval(()=>{if(!document.hidden)read();},1500);
}
let selectedExample=null,policyVersion=0,policyPending=false,policyRendered=null;
async function calculate(userRequested=false){
 const select=document.querySelector('#preset'), button=document.querySelector('#calculate');
 if(!userRequested&&(policyPending||!selectedExample||document.hidden))return;
 if(userRequested){selectedExample=select.value;policyRendered=null;clear('Calculating on the private fictional reference…');}
 const selected=selectedExample, ours=++policyVersion;
 button.disabled=true;select.disabled=true;policyPending=true;
 try{
  const response=await fetch('/api/scoring-replay-lab/ordinary-example?example='+encodeURIComponent(selected),{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000)});
  const j=await response.json();if(ours!==policyVersion||document.hidden)return;
  if(!response.ok||j.status!=='fictional-reference'||j.posting!==false||j.officialPoints!==null){
   policyRendered=null;
   clear(j.status==='stale-revision'?'The accounting view changed. Check again before using this example.':'This fictional calculation is not available in the current view.');return;
  }
  const signature=JSON.stringify(j);if(signature===policyRendered)return;
  result.replaceChildren();policyRendered=signature;
  if(j.effects?.length){
   const context=create('article',result);create('h3',context,'Mathematics supported in this view');
   const list=create('ul',context,undefined,'bullet');
   for(const a of j.effects){
    const li=create('li',list);create('span',li,a.label+'.');
    if(a.support?.length)create('p',li,a.support.join(' or '),'caption');
    if(a.roles?.length)create('p',li,a.roles.join('; '),'caption');
   }
   if(j.effects.some(effect=>effect.roles?.length))create('p',context,'These factual roles do not decide ownership or share.','caption');
  }
  for(const row of j.rows){
   const article=create('article',result);create('h3',article,row.label);
   if(row.before!==null)create('p',article,'Before → after: '+exactText(row.before)+' → '+exactText(row.after),'fraction');
   if(row.delta!==null)create('p',article,'Exact change: '+exactText(row.delta)+' fictional units.');
   if(row.note)create('p',article,row.note,'caption');
  }
  for(const row of j.allocations??[]){
   const article=create('article',result);create('h3',article,row.label);
   create('p',article,'Fictionally accrued: '+exactText(row.accrued)+' exact units. Whole display: '+exactText(row.whole)+'. Fractional carry: '+exactText(row.carry)+'.');
   create('p',article,'Not posted or earned. Fractional carry remains separate from the whole display.','caption');
  }
  say('Fictional reference only. Nothing was earned or issued.');
 }catch{if(ours===policyVersion&&!document.hidden){policyRendered=null;clear('This fictional calculation is not available in the current view.');}}
 finally{if(ours===policyVersion){button.disabled=false;select.disabled=false;policyPending=false;}}
}
if(view.kind==='policy'){
 const reset=()=>{selectedExample=null;++policyVersion;policyRendered=null;policyPending=false;document.querySelector('#calculate').disabled=false;document.querySelector('#preset').disabled=false;clear('Choose an example to calculate.');};
 document.querySelector('#calculate').addEventListener('click',()=>calculate(true));
 document.querySelector('#preset').addEventListener('change',reset);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
 addEventListener('pagehide',reset);
 setInterval(()=>{if(selectedExample&&!document.hidden)calculate();},1500);
}
if(view.kind==='history'){
 const form=document.querySelector('#history-selection'),cut=document.querySelector('#history-cut'),mode=document.querySelector('#history-mode');
 let currentHistory=null;
 function forget(){
  currentHistory?.abort();
  currentHistory=null;
  clear('Choose a time cut to see recorded observations.');
 }
 form.addEventListener('change',forget);
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  currentHistory?.abort();
  const run=new AbortController();
  currentHistory=run;
  clear('Checking the retained observations…');
  const instant=cut.value.length===16?cut.value+':00Z':cut.value+'Z';
  const selector=new URLSearchParams({asOf:instant,mode:mode.value});
  try{
   const reply=await fetch('/api/scoring-replay-lab/historical?'+selector,{cache:'no-store',credentials:'same-origin',signal:run.signal});
   const data=await reply.json();
   if(run!==currentHistory)return;
   if(!reply.ok||data.profile!=='lts.historical-timeline-read/1'||data.coverage?.valuation!==null||
       !Array.isArray(data.timeline)||!Array.isArray(data.held))throw Error('Historical records unavailable');
   result.replaceChildren();
   create('p',result,data.coverage.explanation,'caption');
   create('p',result,'Observation cutoff: '+data.selection.observedBy,'caption');
   if(!data.timeline.length)create('p',result,'The retained source establishes no visible observations at this cutoff.');
   for(const group of data.timeline){
    const section=create('article',result);
    create('h3',section,group.start===group.end?group.start:group.start+' to '+group.end);
    const list=create('ul',section,undefined,'bullet');
    for(const row of group.observations){
     const item=create('li',list,(row.target??('Pull request '+row.pullRequest))+'. '+row.description);
     if(row.scopeRelation==='pre-window-context')create('span',item,' Earlier context.','caption');
     for(const source of row.sources??[]){
      const url=new URL(source.url);
      if(url.protocol==='https:'&&['github.com','api.github.com'].includes(url.hostname)){
       const anchor=create('a',item,' Source record');
       anchor.href=url.href;
      }
     }
    }
   }
   if(data.held.length)create('p',result,data.held.length+' recorded observations remain undated or unresolved.','caption');
   say(data.counts.inWindow+' displayed observations within the selected window.');
  }catch{
   if(run===currentHistory)clear('Historical observations are unavailable for this selection.');
  }
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden)forget();});
 addEventListener('pagehide',forget);
}
document.documentElement.dataset.ordinaryReady='yes';
`;
