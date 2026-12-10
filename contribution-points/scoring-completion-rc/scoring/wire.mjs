import {createHash,createPublicKey,verify} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
export {same};
export const REALM='fictional-only', PROFILE='lts.closed-fictional-evidence/1';
export const SHA=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const ID=x=>typeof x==='string'&&/^fixture:[a-z0-9][a-z0-9:-]{0,87}$/.test(x);
export const WHOLE=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,17})$/.test(x);
export const SC=x=>typeof x==='string'&&/^fictional:rc:[a-z0-9][a-z0-9:-]{0,80}$/.test(x);
export const need=(x,why)=>{if(!x)throw new Error(why);};
export const shape=(obj,ks)=>obj!==null&&typeof obj==='object'&&Object.getPrototypeOf(obj)===Object.prototype&&
 Reflect.ownKeys(obj).length===ks.length&&ks.every(k=>Object.hasOwn(obj,k));
export const arr=(x,min,max)=>Array.isArray(x)&&x.length>=min&&x.length<=max;
export const sorted=x=>[...x].sort();
export const uniq=x=>new Set(x).size===x.length;
export const purposes=Object.freeze(['registry','population','receipt','checker','policy','transition','current','tail','simulation']);
export function canonical(v){
 let count=0;
 function out(x,depth){
  need(++count<=100000&&depth<=32,'evidence-canonical-budget');
  if(x===null||typeof x==='boolean'||Number.isSafeInteger(x)&&!Object.is(x,-0))return JSON.stringify(x);
  if(typeof x==='string'){
   need(x.length<=32768&&/^[\x20-\x7e]*$/.test(x),'evidence-nonprinting-or-oversize');
   return JSON.stringify(x);
  }
  if(Array.isArray(x)){
   need(x.length<=20000&&Object.keys(x).length===x.length&&Object.keys(x).every((k,i)=>k===String(i)),'evidence-array-invalid');
   return '['+x.map(z=>out(z,depth+1)).join(',')+']';
  }
  need(x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype,'evidence-plain-json-required');
  const ds=Object.getOwnPropertyDescriptors(x),ks=Object.keys(x).sort();
  need(Reflect.ownKeys(x).length===ks.length&&ks.every(k=>/^[\x21-\x7e]{1,160}$/.test(k)&&Object.hasOwn(ds[k],'value')),
   'evidence-noncanonical-property');
  return '{'+ks.map(k=>JSON.stringify(k)+':'+out(ds[k].value,depth+1)).join(',')+'}';
 }
 return out(v,0);
}
export const hash=(kind,body)=>createHash('sha256').update('lts.scoring-rc/1\0'+kind+'\0'+canonical(body)).digest('hex');
// V4 wire has no domain prefix. Inputs here are limited to printable ASCII.
export const supportHash=body=>createHash('sha256').update(canonical(body)).digest('hex');
export const sigMessage=(purpose,body)=>Buffer.from('lts.scoring-rc/purpose/1\0'+purpose+'\0'+canonical(body));
export const basics=Object.freeze({realm:REALM,posting:false,historical:false,officialPoints:null,
 receipt_authority:null,valuation_authority:null,allocation_authority:null,booking_authority:null,publication_authority:null});
const trustToken=new WeakSet();
export function installFictionalTrust(config,readCurrent){
 need(shape(config,['profile','realm','keys'])&&config.profile===PROFILE&&config.realm===REALM&&
  shape(config.keys,purposes)&&typeof readCurrent==='function','invalid-offline-installation');
 const seen=new Set(), keys={};
 for(const purpose of purposes){
  const k=config.keys[purpose];
  need(typeof k==='string'&&/^[A-Za-z0-9+/]{59}=$/.test(k),'invalid-fictional-public-key');
  const bytes=Buffer.from(k,'base64');
  need(bytes.toString('base64')===k,'noncanonical-fictional-public-key');
  const key=createPublicKey({key:bytes,type:'spki',format:'der'});
  need(key.asymmetricKeyType==='ed25519'&&!seen.has(k)&&bytes.length===44,'fictional-authority-separation-required');
  seen.add(k); keys[purpose]=key;
 }
 const installation=Object.freeze({id:hash('installation',config),check(purpose,envelope){
  need(Object.hasOwn(keys,purpose)&&shape(envelope,['purpose','body','signature'])&&envelope.purpose===purpose&&
   typeof envelope.signature==='string'&&/^[A-Za-z0-9+/]{86}==$/.test(envelope.signature),'missing-exact-'+purpose+'-attestation');
  const signature=Buffer.from(envelope.signature,'base64');
  const payload=JSON.parse(canonical(envelope.body));
  need(payload?.realm===REALM&&payload?.profile===PROFILE&&signature.toString('base64')===envelope.signature&&
   verify(null,sigMessage(purpose,payload),keys[purpose],signature),'unverified-'+purpose+'-attestation');
  return payload;
 },current(scope){return this.check('current',readCurrent(scope));}});
 trustToken.add(installation);return installation;
}
export function authenticInstallation(x){return trustToken.has(x);}
