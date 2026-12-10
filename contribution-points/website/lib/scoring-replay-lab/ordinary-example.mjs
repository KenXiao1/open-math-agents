import {broker,reviewEnabled,localReviewCookie,parseReview} from './review-transport.mjs';
import {privateHeaders,unavailable} from './transport.mjs';
import {simulate} from './review-simulator.mjs';
import {exactText,caption} from './ordinary-model.mjs';
import {readFictionalPolicy} from './rc2-policy-preview.mjs';

const demonstrationScope='fixture:partial-x-y-scope';
const json=(status,code=200,extra={})=>Response.json({status,posting:false,officialPoints:null,...extra},{status:code,headers:privateHeaders});
function exact(value){if(exactText(value)===null)throw Error('Unsupported exact display value');return value;}
function pair(p){return exact(p.n+'/'+p.d);}
const operationName={'establish':'Original verified benefit','grow':'Additional verified benefit','correction':'Correction to supported benefit','reaffirm':'Independently reaffirmed support','restatement':'No additional effect'};
const policyName={'linear-baseline-v1':'Linear cumulative alternative','nonlinear-challenger-v1':'Curved cumulative alternative'};
const scopeKey=q=>[q.scope,q.frame_id];
const fullKey=q=>JSON.stringify([...scopeKey(q),q.policy_id,q.effect_id,q.revision]);
function simple(q,label,note=null){return {label,before:exact(q.baseline),after:exact(q.successor),delta:exact(q.delta),note};}
function rows(quotes){
 if(!Array.isArray(quotes)||quotes.length!==5)throw Error('Unreviewed comparison sequence');
 const commitment=q=>JSON.stringify([...scopeKey(q),q.policy_id,q.effect_id]);
 return quotes.map((q,i)=>{
  if(commitment(q)!==commitment(quotes[0])||q.revision!==String(i+1)||!Object.hasOwn(operationName,q.operation)||q.posting!==false||q.officialPoints!==null||
      !/^[0-9]{1,6}$/.test(q.exact_measured_after??'')||!/^[0-9]{1,6}$/.test(q.exact_measured_before??''))throw Error('Incompatible comparison frames');
  const prior=i===0?q.exact_measured_before:quotes[i-1].exact_measured_after;
  const reconstruction=q.reconstruction_measured_before??q.exact_measured_before;
  if(!/^[0-9]{1,6}$/.test(reconstruction))throw Error('Incompatible reconstruction measurement');
  const note='Supported capabilities across recorded states: '+prior+' → '+q.exact_measured_after+'.'+
   (q.operation==='correction'?' The corrected value was recalculated against its historical comparator ('+reconstruction+' → '+q.exact_measured_after+'), not priced as a new gain.':'');
  return simple(q,operationName[q.operation],note);
 });
}
function observedEffects(q){
 if(!Array.isArray(q.effect_assets)||q.effect_assets.length>12)throw Error('Unbounded effects');
 return q.effect_assets.filter(a=>a.state==='supported').map(a=>{
  if(!/^[1-9][0-9]{0,5}$/.test(a.label??'')||!Array.isArray(a.supportEvidence)||a.supportEvidence.length>12)throw Error('Unsupported exact witness label');
  const ps=new Set();for(const e of a.supportEvidence)for(const r of e.roles??[]){
   if(!/^[a-z][a-z-]{0,30}$/.test(r.role??''))throw Error('Unsupported exact contributor role');
   ps.add(caption(r.participant)+' · '+r.role.replace(/-/g,' '));
  }
  return {label:'A verified sum of two squares for '+a.label,roles:[...ps]};
 });
}
export async function GET(req){
 if(!reviewEnabled(req)||process.env.LTS_PRIVATE_RC_UI!=='1')return unavailable();
 const t=new URL(req.url),visitor=localReviewCookie(req.headers),example=t.searchParams.get('example');
 if(!visitor)return json('unauthorized',403);
 if([...t.searchParams.keys()].length!==1||!['progression','alternatives','proposed-v2'].includes(example))return json('invalid-request',400);
 try{
   const check=await broker(parseReview(new URLSearchParams({scope:demonstrationScope,limit:'1'})),visitor);
   if(check.denied)return json('unauthorized',403);
   if(check.body?.status!=='current')return json('unavailable',503);
   if(example==='proposed-v2'){
     const preview=readFictionalPolicy();
     return json(preview.status,200,{rows:preview.policies,effects:preview.effects.map(effect=>({...effect,roles:[]}))});
   }
   const origin=process.env.LTS_RC_EXAMPLE_ORIGIN,key=process.env.LTS_RC_EXAMPLE_KEY;
   if(!origin&&!key&&example==='alternatives'){
     // Frozen V5 alternatives remain a separate unrelated example when the
     // exact successor's independent approved scorer/ledger inputs are absent.
     const {results}=simulate('progress');
     return json('fictional-reference',200,{rows:results.map((r,i)=>({label:r.label,before:pair(r.exact.before),after:pair(r.exact.after),delta:pair(r.exact.delta),
       note:i===3?'This is a distinct application frame. It is not added to the earlier comparisons.':'Not a balance or an award.'}))});
   }
   if(!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(origin??'')||! /^[a-f0-9]{64}$/.test(key??'')||key===process.env.LTS_PARTIAL_SERVICE_CAPABILITY)return json('unavailable',503);
   const r=await fetch(origin+'/example',{headers:{authorization:'Bearer '+key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
   if(!r.ok)return json('unavailable',503);
   const bytes=await r.text();if(bytes.length>250000)throw Error('Bounded example output');
   const x=JSON.parse(bytes);
   if(x.posting!==false||x.realm!=='fictional-only')return json('unavailable',503);
   if(x.ledger?.serve_status==='stale_revision')return json('stale-revision',409);
   if(x.ledger?.serve_status==='withdrawn_visibility')return json('current-example-not-available',409);
   const q=x.quotes?.at(-1), ledger=x.ledger;
   if(!ledger||ledger.serve_status!=='current'||!q||q.revision!=='5'||q.scope!=='fictional:rc:progress'||ledger.collective_exact!==q.successor||
      ledger.profile!=='lts.fictional-exact-entitlement/1'||ledger.posted!==false||ledger.genuine_earned!==null||ledger.whole_units_are_display_only!==true||
      fullKey(ledger)!==fullKey(q)||JSON.stringify(ledger.supported_atoms)!==JSON.stringify(q.supported_atoms)||
      !Array.isArray(ledger.history)||ledger.history.at(-1)?.quote_id!==q.quote_id)return json('unavailable',503);
   if(example==='alternatives'){
     const qs=x.alternatives, standard=x.quotes[1], sameSource=y=>JSON.stringify([scopeKey(y),y.evidence_cut,y.supported_atoms,y.exact_measured_before,y.exact_measured_after]);
     if(!Array.isArray(qs)||qs.length!==2||new Set(qs.map(z=>z.policy)).size!==2||qs.some(y=>y.posting!==false||y.officialPoints!==null||y.revision!=='2'||!Object.hasOwn(policyName,y.policy)||sameSource(y)!==sameSource(standard)))throw Error('Incomparable policy selection');
     return json('fictional-reference',200,{rows:qs.map(y=>simple(y,policyName[y.policy],'Same independently verified additional capability. The illustrative rules value it differently.'))});
   }
   if(!Array.isArray(ledger.participants)||ledger.participants.length>12||ledger.participants.some(p=>p.posted!==false||p.authorized_realization!=='0/1'))return json('unavailable',503);
   const allocations=ledger.participants.map(p=>({label:caption(p.participant_id),accrued:exact(p.accrued_exact),whole:exact(p.whole_accrued+'/1'),carry:exact(p.fractional_carry)}));
   return json('fictional-reference',200,{rows:rows(x.quotes),allocations,effects:observedEffects(q)});
 }catch{return json('unavailable',503);}
}
