import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compareVersionedWitnesses,inspectVersionedWitness} from './versioned-effects.mjs';
import {completionWitnesses,versionedCases} from './versioned-cases.mjs';

test('reconstruct the four frozen old reservation hashes without treating syntactic changes as new coverage',()=>{
 const old={...structuredClone(completionWitnesses.A01),subject:'fixture:same-finite-question'};
 const wider=structuredClone(old);
 wider.domain.obligation.allowed=[1,3,4];
 assert.equal(inspectVersionedWitness(old).atom,'b2524954ec3fab2eee0a96bf3f1050e373fca373649e2e2c58f7da5fb6cf18b8');
 assert.equal(inspectVersionedWitness(wider).atom,'49d8f82dd42947457dfd83d0f8bf92646dfe38bdc45d68acb23c77ba913df760');
 assert.equal(compareVersionedWitnesses(old,wider).relation,'equivalent');
 const lookup=structuredClone(completionWitnesses.F03);
 lookup.subject='fixture:same-catalogue';
 Object.assign(lookup.domain.tasks[0],{id:'fixture:same-lookup',before:'fixture:old-wrong',after:'fixture:canonical',
  required:'fixture:canonical',unaffectedBefore:['fixture:z'],unaffectedAfter:['fixture:z']});
 Object.assign(lookup,{coordinate:'fixture:same-lookup',witness:{before:'fixture:old-wrong',after:'fixture:canonical',
  unaffectedBefore:['fixture:z'],unaffectedAfter:['fixture:z']}});
 assert.equal(inspectVersionedWitness(lookup).atom,'1afe092d90b18267452e3ffd16d1780ce0347199767169b263544578f4d738dc');
 const stale=structuredClone(lookup);
 stale.witness.before=stale.domain.tasks[0].before='fixture:another-wrong-alias';
 assert.equal(inspectVersionedWitness(stale).atom,'f58bbd3a0e8edfbd1b48b66cf7a2702a20cf8654b6ad335779d0a24f17baa8bd');
 assert.equal(compareVersionedWitnesses(lookup,stale).relation,'equivalent');
});

test('hold partial, equivalent, contradictory and relabelled coverage while preserving a separately checked residual',()=>{
 const expected={
  'A01-versioned-equivalent':['equivalent',3,0],
  'A01-versioned-partial':['partial-overlap',2,1],
  'A01-versioned-residual':['disjoint',0,1],
  'A01-versioned-contradiction':['incomparable',3,0],
  'F03-versioned-equivalent':['equivalent',1,0],
  'F02-versioned-equivalent':['equivalent',1,0],
  'F03-versioned-distinct':['different-subject',0,1],
 };
 for(const [name,witness] of Object.entries(versionedCases)){
  const result=compareVersionedWitnesses(witness.category==='A01'?completionWitnesses.A01:completionWitnesses.F03,witness);
  assert.deepEqual([result.relation,result.shared.length,result.remaining.length],expected[name],name);
  assert.notEqual(result.earlier.atom,result.later.atom,name);
  assert.notEqual(result.earlier.evidence,result.later.evidence,name);
 }
 const malformed=structuredClone(versionedCases['A01-versioned-partial']);
 malformed.witness.pop();
 assert.throws(()=>inspectVersionedWitness(malformed),/incomplete-or-false-root-proof/);
 const substituted=structuredClone(versionedCases['F03-versioned-equivalent']);
 substituted.witness.unaffectedAfter=['fixture:different-unaffected-record'];
 assert.throws(()=>inspectVersionedWitness(substituted),/not-a-preserved-functional-repair/);
});
