/** Adapter to a caller-pinned frozen scorer, not an authority or new rate engine. */
import {compareAllocations} from './allocation.mjs';
import {need,hex} from './arith.mjs';
const boundary={profile:'lts.private.scored-allocation-challenger/1',realm:'fictional-only',posting:false,officialPoints:null};
export function simulateFrozenQuote(frozenScore,input,authority,weights){
 need(typeof frozenScore==='function'&&input?.policy?.realm==='fictional-only','fictional-frozen-policy-required');
 const q=frozenScore(input,authority);
 need(q?.realm==='fictional-only'&&q.posting===false&&q.points===null&&q.ownership===null&&q.allocation===null&&q.entitlement===null,
   'nonposting-frozen-result-required');
 if(q.status==='HOLD')return {...boundary,status:'HOLD',reason:q.reason,result:null};
 need(q.status==='HYPOTHETICAL'&&q.verified?.deltas?.length===1
   &&q.verified.deltas[0].frame===input.policy.axis?.frame&&hex(input.policy.axis?.frame)
   &&[q.rule,q.quote,q.verified.transition].every(hex),'frozen-score-frame-or-exact-authority-mismatch');
 return {...boundary,status:'OK',frame:input.policy.axis.frame,unit:q.verified.deltas[0].unit,rule:q.rule,quote:q.quote,
  transition:q.verified.transition,result:compareAllocations({pool:q.exact.delta,weights})};
}
