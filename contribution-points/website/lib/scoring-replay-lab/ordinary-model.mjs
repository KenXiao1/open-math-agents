export const root = '/contributions/review-preview';
export const people = Object.freeze({bao:'Bao',dee:'Dee',lin:'Lin',mira:'Mira',researcher:'Researcher',empty:'New contributor'});
const scope='fixture:partial-x-y-scope', work='fixture:partial-x-y';
const problemTitle='Progress on a partially solved problem';
export const caption = s => ({...people,alba:'Alba',bo:'Bo','rc-alba':'Alba','rc-bo':'Bo','rc-casey':'Casey'})[s?.replace(/^fixture:/,'')] ?? 'Contributor';
export function fixedQuery(parts){
  const [a,b,c,...extra]=parts;
  if(extra.length)return {kind:'not-found'};
  if(parts.length===0)return {kind:'home',title:'Understand contributions'};
  if(!b&&a==='contributors')return {kind:'contributors',title:'Contributors'};
  if(a==='contributors'&&Object.hasOwn(people,b??'')&&(!c||['earlier','large'].includes(c))){
    const title=people[b];
    return {kind:'profile',title,person:b,section:c??'current',params:{scope:c==='large'?'fixture:history-many-scope':scope,participant:'fixture:'+b,
      ...(c==='earlier'?{mode:'all-assertions'}:{}),limit:'10'}};
  }
  if(!b&&a==='problems')return {kind:'problems',title:'Problems'};
  if(a==='problems'&&b==='partial-progress'&&(!c||['changes','independent-results'].includes(c)))return c==='independent-results'?
    {kind:'problem-detail',title:'Independent partial results',params:{scope,work,limit:'1'}}:c?
    {kind:'changes',title:'Changes to contributor roles',params:{scope,work,view:'roles',limit:'5'}}:
    {kind:'problem',title:problemTitle,params:{scope:'fixture:partial-domain',limit:'10'}};
  if(!b&&a==='leaderboard')return {kind:'leaderboard',title:'Leaderboard and totals'};
  if(!b&&a==='points-guide')return {kind:'guide',title:'Points Guide'};
  if(!b&&a==='history')return {kind:'history',title:'Historical replay'};
  if(a==='problems'&&b==='verified-growth'&&!c)return {kind:'policy',title:'Verified growth: a fictional comparison'};
  if(!b&&a==='policy-example')return {kind:'policy',title:'Try a fictional scoring example'};
  return {kind:'not-found',title:'Page not available'};
}
export const problems=Object.freeze({
  'scope-unavailable':'This contribution view is unavailable. It does not show the full history.',
  'record-not-available':'This record is not available in the current view.',
  'index-incomplete':'This history is incomplete. Missing entries do not mean no work was done.',
  'authority-unavailable':'The current view needs a fresh approval. Earlier information is not shown as current.',
  'identity-unresolved':'This contributor could not be resolved. History is not available.',
  'identity-ambiguous':'More than one identity matches. History is not available.',
  'projection-lag':'An update is still being prepared. Earlier information is not shown as current.',
  'bound-exceeded':'This view is larger than the reviewed limit. A complete history cannot be shown.',
  'stale-cursor':'The history changed. Return to the first page before continuing.',
  'withdrawn':'This view has been withdrawn. Earlier copies may still exist.',
  'unauthorized':'This private view is not available to your session.',
  'unavailable':'The current view could not be checked. Previously read data are not shown as current.'
});
export function explainRead(r){
 if(r?.status!=='current')return problems[r?.status]??problems.unavailable;
 if(!Array.isArray(r.records))return problems.unavailable;
 if(r.records.length===0&&r.completeAuthorizedScope===true)return 'No currently visible contributions in this authorized view. This does not mean no work was done.';
 return r.completeAuthorizedScope===true?'Current authorized view.':'Current page only. More records may be available.';
}
export function exactText(v){
 if(typeof v!=='string'||! /^(0|-?[1-9][0-9]{0,80})\/[1-9][0-9]{0,80}$/.test(v))return null;
 const [n,d]=v.split('/');let a=BigInt(n);if(a<0n)a=-a;let b=BigInt(d);
 while(b!==0n)[a,b]=[b,a%b];
 return a===1n?(d==='1'?n:v):null;
}
