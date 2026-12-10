import {need} from './wire.mjs';

export function economicEffects(before,after,comparator){
 const prior=before.map(x=>x.atom).filter(id=>id!==comparator);
 const supported=after.map(x=>x.atom).filter(id=>id!==comparator);
 return {supported,added:supported.filter(id=>!prior.includes(id)),removed:prior.filter(id=>!supported.includes(id))};
}

export function isNeutralPrefixCut(operation,index,comparison,difference){
 return comparison==='no-measured-change'&&difference==='0/1'&&
  (index===0?operation==='establish':operation==='restatement');
}

export function checkOperation({operation,observed},index,added,removed,difference,priorEffects,directed){
 const sign=BigInt(difference.split('/')[0]);
 if(operation==='establish'){
  need(index===0&&sign>0n,'establish-requires-exact-first-positive-eligible-cut');
 }else if(operation==='grow'){
  need(index>0&&(directed||removed.length===0)&&added.length>0&&sign>0n,
   'growth-requires-strict-supported-residual-without-silent-removal');
 }else if(operation==='restatement'){
  need(index>0&&added.length===0&&removed.length===0&&sign===0n,'restatement-changed-semantic-effect-or-value');
 }else if(operation==='correction'||operation==='withdraw'){
  need(index>0&&removed.length>0&&(!directed||observed.every(x=>!removed.includes(x.id)))&&
   (operation==='correction'||sign<0n),'no-separate-justification-for-incomparable-effect-loss');
  need(operation==='withdraw'?(directed||added.length===0)&&observed.length===0:observed.length>0,
   'correction-or-withdrawal-disposition-mismatch');
 }else if(operation==='reaffirm'){
  need(index>0&&(directed||removed.length===0)&&added.length>0&&added.every(a=>priorEffects.has(a))&&sign>0n,
   'restoration-requires-old-effect-and-new-exact-supported-retained-evidence');
 }else throw Error('unsupported-lifecycle-intent');
}
