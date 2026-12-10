/** Single disposable ordinary small-fiction control; no caller inputs. */
import {vector,fixtureAuthority} from './engine/vectors.mjs';
import {scoreFictional} from './engine/scoring.mjs';
const config=vector({before:0,after:2,blank:true,scenario:'packaged-fixed-native-control-rc1',
 scope:'fixture:partial-x-y-scope',denominator:'1'});
const out=scoreFictional(config,fixtureAuthority(config)), d=config.comparison.contract;
if(out.status!=='HYPOTHETICAL'||out.posting!==false||out.points!==null||out.allocation!==null||out.quantized?.delta!=='200')
  throw Error('unapproved fixed native source');
process.stdout.write(JSON.stringify({profile:'portable-rc-fixed-native/1',posting:false,value:Number(out.quantized.delta),
 scope:d.scope,comparison:d.comparisonRef,policy:d.afterPolicy,cut:d.afterDigest,source:d.partitionRef,
 coverage:d.coverageRef,atoms:d.afterAtoms.map(a=>a.atom).sort()})+'\n');
