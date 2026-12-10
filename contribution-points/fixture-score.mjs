/** Fixed fictional demonstration. No request-body ingestion, credentials or live authority. */
import {vector,fixtureAuthority} from './engine/vectors.mjs';
import {scoreFictional} from './engine/scoring.mjs';
const a=vector({before:0,after:2,blank:true,scenario:'packaged-fixed-conservation',scope:'fixture:portable-scope',denominator:'1'});
const p=scoreFictional(a,fixtureAuthority(a));
if(p.status!=='HYPOTHETICAL'||p.posting!==false||p.points!==null||p.allocation!==null
    ||p.exact?.delta?.n!=='2'||p.exact?.delta?.d!=='1'||p.quantized?.delta!=='200') throw new Error('fixed fixture differs');
const e=a.comparison.contract;
console.log(JSON.stringify({profile:'portable-fixed-only/1',posting:false,officialPoints:null,
 scope:e.scope,comparison:e.comparisonRef,policy:e.afterPolicy,cut:e.afterDigest,
 observedExact:p.exact.delta,minor:Number(p.quantized.delta),atoms:e.afterAtoms.map(x=>x.atom).sort(),
 source:e.partitionRef,coverage:e.coverageRef}));
