/** Nonposting, exact bounded fictional timeline comparator. Not a monetary ledger. */
import {createHash} from 'node:crypto';
import {exactCarry} from './allocation.mjs';
import {need,cmp,actor,hex,fields,list,read,wire,Q,eq,sub,add,sum,zero,compare} from './arith.mjs';
const schema=['realm','posting','id','scope','frame','policy','kind','predecessor','cut','evidence','pool','weights'];
const mode=new Set(['initial','growth','ownership','correction']);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b); // callers use reduced, sorted projections.

function clean(input){
 need(fields(input,schema)&&input.realm==='fictional-only'&&input.posting===false,'invalid-fictional-nonposting-command');
 need(actor(input.id)&&actor(input.scope)&&[input.frame,input.policy,input.cut,input.evidence].every(hex)
     &&(input.predecessor===null||hex(input.predecessor))&&mode.has(input.kind),'invalid-exact-command-identities');
 const value=exactCarry({pool:input.pool,weights:input.weights});
 // Preserve exact authorized wire amounts and order; sorted normalized view is separate.
 const body=Object.fromEntries(schema.map(k=>[k,input[k]]));
 body.pool=wire(read(input.pool));
 body.weights=input.weights.map(z=>({person:z.person,weight:wire(read(z.weight))}));
 return {body,value};
}
const digest=body=>createHash('sha256').update('lts.private.fractional-command/1\0').update(JSON.stringify(body)).digest('hex');
export function commandCommitment(input){return digest(clean(input).body);}

function details(oldValue,newValue,priorHistory){
 const exact=x=>new Map(x?.exact.rows.map(z=>[z.person,read(z.entitlement)])??[]);
 const carry=x=>new Map(x?.carry.rows.map(z=>[z.person,[BigInt(z.whole),read(z.residual)]])??[]);
 const ae=exact(oldValue),be=exact(newValue),ac=carry(oldValue),bc=carry(newValue);
 const everyone=Array.from(new Set([...ae.keys(),...be.keys()])).sort(cmp);
 const result=everyone.map(person=>{
  const moved=sub(be.get(person)??zero,ae.get(person)??zero), wa=ac.get(person)??[0n,zero],wb=bc.get(person)??[0n,zero];
  const whole=wb[0]-wa[0], residual=sub(wb[1],wa[1]);
  need(eq(moved,add(Q(whole),residual)),'fractional-carry-person-movement-not-conserved');
  const previous=priorHistory.get(person)??zero, accumulated=add(previous,moved);
  need(eq(accumulated,be.get(person)??zero),'history-actual-person-movement-not-reconciled');
  priorHistory.set(person,accumulated);
  return {person,exact:wire(moved),whole:String(whole),residual:wire(residual)};
 });
 const delta=sub(read(newValue.pool),oldValue===null?zero:read(oldValue.pool));
 need(eq(delta,sum(result.map(z=>read(z.exact,true)))),'collective-movement-not-reconciled');
 return {movedPool:wire(delta),moves:result};
}

export function replayEntitlements(commands,{pinAuthority}={}){
 need(list(commands,0,256),'invalid-bounded-command-population');
 need(typeof pinAuthority==='function','missing-independent-exact-authority');
 const ids=new Map(),scopes=new Map(), journal=[],cuts=new Map();
 for(const input of commands){
  const {body:cmd,value}=clean(input), commitment=digest(cmd);
  const old=ids.get(cmd.id);
  if(old){
   need(old===commitment,'command-identity-already-used-for-different-body');
   continue;
  }
  need(pinAuthority(commitment)===commitment,'missing-independent-exact-command-authority');
  need(!cuts.has(cmd.cut),'cut-identity-reused');
  const prior=scopes.get(cmd.scope);
  if(!prior)need(cmd.kind==='initial'&&cmd.predecessor===null,'original-exact-predecessor-required');
  else {
   need(cmd.kind!=='initial'&&cmd.predecessor===prior.head,'stale-exact-predecessor');
   need(prior.policy===cmd.policy&&prior.frame===cmd.frame,'cannot-replace-immutable-policy-or-frame');
   if(cmd.kind==='ownership')need(same(prior.current.pool,value.pool),'ownership-only-must-conserve-pool');
   if(cmd.kind==='growth'){
    need(same(prior.current.shareVector,value.shareVector),'fixed-normalized-shares-required');
    need(compare(read(value.pool),read(prior.current.pool))>=0,'growth-cannot-reduce-pool');
   }
  }
  // Compute exact movements (including reversals against *effective* state);
  // do not mutate a caller supplied object or issue any actual debit.
  const nextAmounts=new Map(prior?.nextAmounts??[]);
  const before=prior?.current??null;
  const measured=details(before,value,nextAmounts);
  const residueEpoch={scope:cmd.scope,policy:cmd.policy,frame:cmd.frame};
  journal.push({id:cmd.id,commitment,kind:cmd.kind,cut:cmd.cut,predecessor:cmd.predecessor,evidence:cmd.evidence,
    ...residueEpoch,...measured,after:value});
  scopes.set(cmd.scope,{...residueEpoch,head:commitment,cut:cmd.cut,current:value,nextAmounts});
  cuts.set(cmd.cut,commitment);ids.set(cmd.id,commitment);
 }
 return {profile:'lts.private.fictional-fractional-journal/1',realm:'fictional-only',posting:false,officialPoints:null,crossScopeTotal:null,
  journal,scopes:[...scopes].sort((a,b)=>cmp(a[0],b[0])).map(([,entry])=>({
    scope:entry.scope,policy:entry.policy,frame:entry.frame,head:entry.head,cut:entry.cut,current:entry.current,
  }))};
}
