import {createHash} from 'node:crypto';
const hash=x=>createHash('sha256').update(x).digest('hex');
const name="[\\p{L}_][\\p{L}\\p{M}\\p{Nd}_'.]*", names=new RegExp(name,'gu');
const flag='SOURCE-OBSERVATION-ONLY';
const cap=8*1024*1024;
function masked(s){
  // UTF-16 indices remain unchanged (including astral chars); convert to byte offsets only at emission.
  const a=s.split('');let depth=0,mode='code',esc=false;
  for(let i=0;i<a.length;i++){const c=s[i],n=s[i+1];let pair=false;
    const quoteBoundary=(mode==='code'&&c==='"')||(mode==='str'&&!esc&&c==='"');if(mode==='code'){
      if(c==='/'&&n==='-'){mode='block';depth=1;pair=true}
      else if(c==='-'&&n==='-'){mode='line';pair=true}
      else if(c==='"'){mode='str';esc=false}
      else continue;
    }else if(mode==='line'&&c==='\n'){mode='code';continue}
    else if(mode==='str'){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')mode='code'}
    else if(mode==='block'&&c==='/'&&n==='-'){depth++;pair=true}
    else if(mode==='block'&&c==='-'&&n==='/'){if(--depth===0)mode='code';pair=true}
    if(c!=='\n'&&c!=='\r')a[i]=quoteBoundary?'\ufffc':' ';if(pair)a[++i]=' ';
  }
  return {s:a.join(''),closed:mode==='code'||mode==='line'};
}
const brackets={'(':')','{':'}','[':']','⟨':'⟩','⦃':'⦄'};
function walk(s,fn){
 const stack=[];for(let i=0;i<s.length;i++){const c=s[i];if(c in brackets){stack.push(brackets[c]);continue}
 if(')}]⟩⦄'.includes(c)){if(stack.pop()!==c)return false;continue} if(!stack.length)fn(i,c)}
 return !stack.length;
}
const unique=a=>[...new Set(a)].sort();
function outer(s){s=s.trim();while(s.startsWith('(')&&s.endsWith(')')){const m=s.slice(1,-1);if(!walk(m,()=>{}))break;s=m.trim()}return s}
function splitSymbol(s,sym){const p=[];if(!walk(s,(i,c)=>{if(c===sym)p.push(i)}))return null;if(!p.length)return [s];return [...p,s.length].map((at,k)=>s.slice(k?p[k-1]+1:0,at).trim())}
function shape(s){
 const unknown={status:'opaque-source',premises:[],components:[],quantifier:null};
 if(!s||!walk(s,()=>{})||/[«»\x60\ufffc]/u.test(s))return unknown;
 let top='';walk(outer(s),(_i,c)=>top+=c);
 if(/<\||\|>|\$|·|=>|(?:^|\s)(?:let|match|do|by|if|fun|show|have|where|calc|in|from|return|suffices)\b/u.test(top))return unknown;
 let v=outer(s);if(/^[∀∃λ]/u.test(v))return {...unknown,status:'binder-retained',quantifier:v[0],components:[v]};
 // At top level ↔ is lower precedence than implication, disjunction than conjunction.
 if(splitSymbol(v,'↔').length>1)return {...unknown,status:'opaque-equivalence',components:[v]};
 // A right operand may bind over the remaining text e.g. A → ∀ x, P x → Q x.
 let pieces=splitSymbol(v,'→');if(!pieces||!pieces.every(Boolean))return unknown;
 if(pieces.length>1&&pieces.slice(0,-1).some(x=>/[∀∃λ]/u.test(x)))return unknown;
 const premises=pieces.slice(0,-1);v=outer(pieces.at(-1));
 if(/^[∀∃λ]/u.test(v)||splitSymbol(v,'∨').length>1)return {status:'bounded-display',premises,components:[v],quantifier:/^[∀∃λ]/u.test(v)?v[0]:null};
 const cs=splitSymbol(v,'∧');if(!cs||cs.some(x=>!x)||cs.slice(0,-1).some(x=>/[∀∃λ]/u.test(outer(x))&&!x.trim().startsWith('(')))return unknown;
 return {status:'bounded-display',premises,components:cs,quantifier:null};
}
const tyref=new RegExp('(?:type_of%|typeOf%)\\s*\\(*\\s*@?('+name+')','gu');
const reflist=s=>unique(Array.from(s.matchAll(tyref),m=>m[1]));
const commit=raw=>raw===null?null:hash(Buffer.from(raw,'utf8'));
export function extractSource(bytes,{path='(unspecified)'}={}){
 if(typeof bytes==='string')bytes=Buffer.from(bytes);
 if(!(bytes instanceof Uint8Array)||bytes.length>cap)throw Error('bounded UTF8 source required');
 const src=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),m=masked(src),ms=m.s;
 const out={path,sha256:hash(bytes),byteLength:bytes.length,status:flag,imports:[],declarations:[],unsupported:[],leanExecuted:false,checked:false};
 if(!m.closed){out.unsupported.push({reason:'unterminated lexical form'});return out}
 // Quoted syntax, quoted identifiers and raw/character literals require a real frontend.
 // Refuse the whole artifact instead of interpreting token text as declarations.
 if(/[«»\x60]|(?:^|[\s(:=])r#+\"|(?:^|[\s(:=])'(?:\\.|[^\s'])+'/.test(ms)||/(?:^|[\s(:=])r#+\"/m.test(src)){
   out.unsupported.push({reason:'quotation/character literal outside supported grammar'});return out}
 const lines=[];let st=0;for(let i=0;i<=ms.length;i++){if(ms[i]==='\n'||i===ms.length){lines.push({st,line:ms.slice(st,i)});st=i+1}}
 const markers=[];for(let l=0;l<lines.length;l++){const {line,st}=lines[l];if(/^\S/.test(line))markers.push({at:st,line,l})}
 const pos=new Map([[0,0],[src.length,bytes.length]]),off=i=>{if(!pos.has(i))pos.set(i,Buffer.byteLength(src.slice(0,i)));return pos.get(i)};
 const decl=new RegExp('^(?:(?:private|protected|noncomputable|nonrec|unsafe)\\s+)*(theorem|lemma|def|abbrev|axiom)\\s+('+name+')(?=\\s|:|\\(|\\{|\\[|$)','u');
 const scope=[];let contextUncertain=false;
 for(let j=0;j<markers.length;j++){
  const {at,line,l}=markers[j];let e=markers[j+1]?.at??ms.length;
  let match=line.match(/^namespace\s+([^\s]+)\s*$/u);if(match){scope.push({type:'namespace',value:match[1]});continue}
  match=line.match(/^section(?:\s+([^\s]+))?\s*$/u);if(match){scope.push({type:'section',value:match[1]||''});continue}
  if(/^end(?:\s|$)/.test(line)){const n=line.trim().slice(3).trim(),last=scope.pop();if(!last||(n&&n!==last.value))contextUncertain=true;continue}
  if(/^import\s+/.test(line)){out.imports.push(...line.trim().slice(7).split(/\s+/).filter(Boolean));continue}
  match=line.match(decl);if(!match){if(!/^(?:open\b|variable\b|universe\b|set_option\b|noncomputable section\b)/.test(line))
   out.unsupported.push({line:l+1,reason:'other top-level syntax not interpreted'});continue}
  const seg=ms.slice(at,e).trimEnd(),nm=match[2],kind=match[1],headEnd=match[0].length;e=at+seg.length;
  let colon=-1,assign=-1;walk(seg.slice(headEnd),(k,c)=>{const i=k+headEnd;if(c===':'&&seg[i+1]==='='&&assign<0)assign=i;else if(c===':'&&colon<0&&assign<0)colon=i});
  // Only theorem-like declarations with a complete explicit signature/body split are parsed.
  const already=colon>=0&&(assign>colon||kind==='axiom'),type=already?src.slice(at+colon+1,assign>=0?at+assign:e).trim():null;
  const typem=already?seg.slice(colon+1,assign>=0?assign:seg.length).trim():null;
  const body=assign>=0?src.slice(at+assign+2,e).trim():null,bm=assign>=0?seg.slice(assign+2).trim():'';
  const ns=scope.filter(x=>x.type==='namespace').map(x=>x.value).join('.');
  const groups=shape(typem), topDoc=seg.trimEnd().length;
  const typeNames=reflist(typem||'');const bt=reflist(bm);const bs=bm.replace(tyref,' ');
  const namesInBody=unique(Array.from(bs.matchAll(names),q=>q[0]));const full=src.slice(at,e);
  out.declarations.push({name:nm,qualifiedName:contextUncertain?null:(ns?ns+'.'+nm:nm),kind,line:l+1,
   startByte:off(at),endByte:off(e),spanSha256:commit(full),statement:type,statementSha256:commit(type),
   body,bodySha256:commit(body),explicitBinders:already?src.slice(at+headEnd,at+colon).trim():null,
   ...groups,propositionTree:propositionTree(typem),definitionTree:(['def','abbrev'].includes(kind)&&typem==='Prop'&&bm)?propositionTree(bm):null,sourceProposition:(['def','abbrev'].includes(kind)&&typem==='Prop'&&bm)?shape(bm):null,
   referenceCandidates:{typeOf:unique([...typeNames,...bt]),proofSymbols:namesInBody,bodyTypeOf:bt,
      signatureSymbols:unique(Array.from((typem||'').matchAll(names),q=>q[0]))},
   placeholders:/\b(?:sorry|admit)\b/.test(bm),assurance:'source-only',requiresAmbientContext:true, proofTermDependencies:null,
   syntaxBoundary:already?'candidate-not-elaborated':'unsupported-signature',bodyTokenEndByte:off(at+topDoc)});
 }
 out.imports=unique(out.imports);return out;
}

const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=8192;
const must=(v,s)=>{if(!v)throw Error(s)};
const ids=(x,tag,cap=16384)=>{must(Array.isArray(x)&&x.length<=cap&&x.every(text)&&new Set(x).size===x.length,tag);return [...x].sort()};
const sortId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const enumRel=['original','copy','projection','independent-route','composition','application','adaptation','unresolved'];
const graphCache=new WeakSet();
function freeze(x){Object.freeze(x);for(const v of Object.values(x))if(v&&typeof v==='object'&&!Object.isFrozen(v))freeze(v);return x}
const noaward={nonposting:true,eligibility:null,points:null,beneficialOwnership:null,operationalUse:null,verifiedProofTermUse:null};
export function buildGraph({frame,effects,routes}={}){
 must(text(frame)&&Array.isArray(effects)&&effects.length&&effects.length<=4096&&Array.isArray(routes)&&routes.length<=8192,'missing/unbounded frame inventory');
 const es=effects.map(x=>{must(x&&text(x.id)&&text(x.meaning),'invalid effect definition');return {id:x.id,meaning:x.meaning}}).sort(sortId);
 const keys=new Set(es.map(x=>x.id));must(keys.size===es.length,'duplicate effect key');
 const rs=routes.map(x=>{
  must(x&&text(x.id)&&keys.has(x.effect)&&enumRel.includes(x.relation),'invalid route');
  const req=ids(x.requires,'invalid route prerequisites'),supports=ids(x.supports,'invalid support references'),roles=ids(x.roles,'invalid factual roles');
  must(req.every(k=>keys.has(k))&&supports.length,'unbound requirement or missing support');
  return {id:x.id,effect:x.effect,requires:req,supports,roles,relation:x.relation};
 }).sort(sortId);must(new Set(rs.map(x=>x.id)).size===rs.length,'duplicate route ID');
 const core={version:'v3:semantic-frame:1',frame,effects:es,routes:rs},graph=freeze({...core,specSha256:hash(JSON.stringify(core))});
 graphCache.add(graph);return graph;
}
export function projectGraph(graph,activeRouteIds){
 must(graphCache.has(graph),'not a validated graph; rebuild after transport');
 const active=ids(activeRouteIds,'invalid active route population');const act=new Set(active),mat=new Map(graph.routes.map(r=>[r.id,r]));
 must(active.every(k=>mat.has(k)),'unknown active route');
 const todo=[],remaining=new Map(),wait=new Map(),effective=new Set(),routesByEffect=new Map(),heard=new Set();
 for(const r of graph.routes){if(!act.has(r.id)||r.relation==='unresolved')continue;
   if(!r.requires.length)todo.push(r);remaining.set(r.id,r.requires.length);
   for(const k of r.requires){if(!wait.has(k))wait.set(k,[]);wait.get(k).push(r)}
 }
 for(let ix=0;ix<todo.length;ix++){const r=todo[ix];effective.add(r.id);
  if(!routesByEffect.has(r.effect))routesByEffect.set(r.effect,[]);routesByEffect.get(r.effect).push(r);
  if(heard.has(r.effect))continue;heard.add(r.effect);for(const dep of wait.get(r.effect)||[]){
   const left=remaining.get(dep.id)-1;remaining.set(dep.id,left);if(!left)todo.push(dep);
  }}
 const effects=graph.effects.filter(e=>heard.has(e.id)).map(e=>{const rs=routesByEffect.get(e.id);return {...e,routes:rs.map(r=>r.id).sort(),supports:unique(rs.flatMap(r=>r.supports)),roles:unique(rs.flatMap(r=>r.roles))}});
 const unresolved=active.filter(id=>!effective.has(id)).map(id=>{const r=mat.get(id);return {id,effect:r.effect,reason:r.relation==='unresolved'?'uncertain source/semantic relation':'prerequisites lack independent active support',missing:r.requires.filter(k=>!heard.has(k))}});
 return {...noaward,status:'CONDITIONAL-SOURCE-GRAPH',frame:graph.frame,specSha256:graph.specSha256,effects,unresolved,
  activeRouteIds:active,inactiveRouteIds:graph.routes.filter(r=>!act.has(r.id)).map(r=>r.id),
  notEstablished:graph.effects.filter(e=>!heard.has(e.id)).map(e=>e.id),
  lineage:graph.routes.filter(r=>effective.has(r.id)),assurance:'proposed source interpretation; no authority granted'};
}

function propositionTree(src,depth=0){
 if(!src||depth>=12)return {kind:'opaque'};
 const s=outer(src);if(!walk(s,()=>{})||s.length>65536)return{kind:'opaque'};
 if(/^[∀∃]/u.test(s)){let comma=-1;walk(s,(i,c)=>{if(c===','&&comma<0)comma=i});if(comma<2)return {kind:'opaque',source:s};
  return {kind:s[0]==='∀'?'forall':'exists',binder:s.slice(1,comma).trim(),body:propositionTree(s.slice(comma+1),depth+1),sharedWitness:s[0]==='∃'};
 }
 const p=shape(s);if(!p.components.length)return {kind:'opaque',source:s};
 if(p.premises.length){const parts=splitSymbol(s,'→');return {kind:'implication',requires:parts[0],then:propositionTree(parts.slice(1).join(' → '),depth+1)}}
 if(p.components.length>1)return {kind:'conjunction',components:p.components.map(x=>propositionTree(x,depth+1))};
 return {kind:'source-expression',source:s};
}
// Conservative alternative-support/provenance discovery. These are candidate textual
// matches (not canonical names, elaborated expressions, dependency evidence or novelty).
export function compareSourceObservations(before,after){
 must(before?.status===flag&&after?.status===flag,'two extraction observations required');
 const index=(rows,field)=>{const m=new Map();for(const d of rows){const key=d[field];if(!key)continue;
 if(!m.has(key))m.set(key,[]);m.get(key).push({name:d.qualifiedName??d.name,line:d.line,spanSha256:d.spanSha256})}return m};
 const bl=index(before.declarations,'bodySha256'),sl=index(before.declarations,'statementSha256');
 const pairs=after.declarations.map(d=>({name:d.qualifiedName??d.name,line:d.line,
   spanSha256:d.spanSha256,exactTrimmedBodyCandidates:bl.get(d.bodySha256)||[],
   exactPrintedSignatureCandidates:sl.get(d.statementSha256)||[]}));
 return {...noaward,status:'SOURCE-OBSERVATION-ONLY',before:before.sha256,after:after.sha256,
   identicalArtifact:before.sha256===after.sha256,pairs,
   assurance:'matching printed signatures omit ambient contexts; matching bodies may be generic; no effect, dependence or priority inferred'};
}

