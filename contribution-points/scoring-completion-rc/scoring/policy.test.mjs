import assert from 'node:assert/strict';
import test from 'node:test';
import {scoreFictional,filingBandChallenge} from '../../engine/scoring.mjs';
import {fixtureAuthority,vector} from '../../engine/vectors.mjs';
import {evaluateTransition} from '../../engine/collective.mjs';
import {read,sub,wire} from '../../fractional/arith.mjs';
import {datum} from './assays.mjs';
import {ADDITIVE_POLICY_VERSION,additiveProposal} from './proposed-policy.mjs';
import {checkOperation,economicEffects,isNeutralPrefixCut} from './effect-transition.mjs';

const squares={assay:'registered-squares/v1',domain:{minimum:1,max:100}};
const fixture='fixture:policy-control';

test('one signed reference format derives an envelope from each supported assay domain',()=>{
 const frames=[
  [squares,100],
  [{assay:'actual-use/v1',domain:{tasks:[{id:fixture,input:[3],registeredConsumer:fixture}]}},1],
  [{assay:'failed-universal/v1',domain:{tasks:[{id:fixture,modulus:2,domain:[2,3]}]}},1],
  [{assay:'finite-assurance/v1',domain:{tasks:[{id:fixture,domain:[2,3]}]}},1],
  [{assay:'catalogue-resolution/v1',domain:{tasks:[{id:fixture,required:fixture,before:'fixture:old',after:fixture,
   unaffectedBefore:[],unaffectedAfter:[]}]}},1],
  [{assay:'matched-search/v1',domain:{target:2,input:[0,1,2],originMethod:'linear'},baseline:'linear'},2]
 ];
 const refs=frames.map(([frame,hi])=>{
  const proposal=additiveProposal(frame,{from:'12',until:'200'});
  assert.deepEqual([proposal.version,proposal.from,proposal.until,proposal.tail],[ADDITIVE_POLICY_VERSION,'12','200',null]);
  assert.deepEqual({...proposal.base,anchorRef:null},
   {lo:'0',hi:String(hi),linear:'7',quadratic:'0',denominator:'3',anchorRef:null});
  return proposal.methodology;
 });
 assert.equal(new Set(refs).size,6);
 assert.throws(()=>additiveProposal({...squares,domain:{minimum:3,max:2}}),/unsupported-typed-witness/);
 const larger=additiveProposal({...squares,domain:{minimum:1,max:9000}});
 assert.equal(larger.base.hi,'9000');
 assert.notEqual(larger.base.anchorRef,additiveProposal(squares).base.anchorRef);
});

test('the frozen exact scorer keeps a single additive endpoint across different partitions and orders',()=>{
 const base=additiveProposal(squares).base;
 const price=(before,after)=>{
  const input=vector({before:before.length,after:after.length,scenario:'unit-reference',
   witness:{before,after},blank:before.length===0});
  input.policy={...input.policy,version:ADDITIVE_POLICY_VERSION,base};
  const scored=scoreFictional(input,fixtureAuthority(input));
  assert.equal(scored.status,'HYPOTHETICAL',scored.reason);
  assert.equal(scored.posting,false);
  assert.equal(scored.points,null);
  return [scored.exact.delta,scored.exact.after];
 };
 const all=['25','29','41','65'];
 const expected={n:'28',d:'3'};
 assert.deepEqual(price([],all),[expected,expected]);
 assert.deepEqual(price([],['25']),[{n:'7',d:'3'},{n:'7',d:'3'}]);
 assert.deepEqual(price(['25'],all),[{n:'7',d:'1'},expected]);
 assert.deepEqual(price(['65'],[...all].reverse()),[{n:'7',d:'1'},expected]);
 assert.deepEqual(price(all,[...all].reverse()),[{n:'0',d:'1'},expected]);
});

test('the historical filing bands differ by partition of the same benefits',()=>{
 assert.deepEqual([1,5,17,34].map(n=>filingBandChallenge([n]).minor),['50','300','1000','2000']);
 assert.equal(filingBandChallenge([1,1,1,1,1]).minor,'250');
});

test('a directed correction must remove an actually unsupported incumbent and restoration needs history',()=>{
 const seen=new Set(['best']);
 const operation=(op,supported)=>({operation:op,observed:supported.map(id=>({id}))});
 const check=(op,supported,index,add,remove,delta)=>(
  checkOperation(operation(op,supported),index,add,remove,delta,seen,true)
 );
 assert.throws(()=>check('establish',['baseline'],0,[],[],'0/1'),/first-positive/);
 check('restatement',['baseline','best'],1,[],[],'0/1');
 check('correction',['baseline'],2,['baseline'],['best'],'-28/3');
 assert.throws(()=>check('correction',['baseline','best'],2,['baseline'],['best'],'-28/3'),/incomparable-effect-loss/);
 check('withdraw',[],2,['baseline'],['best'],'-28/3');
 assert.throws(()=>check('withdraw',['baseline'],2,['baseline'],['best'],'-28/3'),/disposition-mismatch/);
 check('reaffirm',['best'],3,['best'],['baseline'],'28/3');
 assert.throws(()=>check('reaffirm',['unseen'],3,['unseen'],['baseline'],'28/3'),/restoration-requires-old-effect/);
});

test('frozen matched-state arithmetic records the actual regression and a separately recomputed potential',()=>{
 const frame={id:'fixed-test-frame',assay:'matched-search/v1',baseline:'linear',
  domain:{target:7,input:[0,1,2,3,4,5,6,7],originMethod:'linear'}};
 const baseline=datum(frame,'fixed-task','linear'), improvement=datum(frame,'fixed-task','binary');
 assert.deepEqual([baseline.quantity,improvement.quantity],['8','4']);
 const base=additiveProposal(frame).base;
 const request=(before,after)=>{
  const input=vector({family:'efficiency',before,after});
  input.policy={...input.policy,version:ADDITIVE_POLICY_VERSION,base,origin:baseline.quantity};
  return input;
 };
 const loss=request(6,2);
 const changed=evaluateTransition(loss.comparison,fixtureAuthority(loss));
 assert.equal(changed.comparison,'regression');
 assert.deepEqual(changed.deltas.map(x=>[x.before,x.after,x.orientedDelta]),[['4','8','-4']]);
 assert.equal(scoreFictional(loss,fixtureAuthority(loss)).status,'HOLD');
 const potential=(endpoint)=>{
  const input=request(2,endpoint);
  const score=scoreFictional(input,fixtureAuthority(input));
  assert.equal(score.status,'HYPOTHETICAL',score.reason);
  return read(score.exact.after);
 };
 assert.deepEqual(wire(sub(potential(2),potential(6))),{n:'-28',d:'3'});
 assert.deepEqual(wire(sub(potential(6),potential(2))),{n:'28',d:'3'});
 const fallback=request(6,4);
 const surviving=evaluateTransition(fallback.comparison,fixtureAuthority(fallback));
 assert.deepEqual(surviving.deltas.map(x=>[x.before,x.after,x.orientedDelta]),[['4','6','-2']]);
 assert.deepEqual(wire(potential(4)),{n:'14',d:'3'});
 assert.deepEqual(wire(sub(potential(4),potential(6))),{n:'-14',d:'3'});
 checkOperation({operation:'correction',observed:[{id:'fallback'}]},2,['fallback'],['best'],'-14/3',new Set(['best']),true);
});

test('returning to the original comparator leaves no economic atoms supported',()=>{
 const objects=(...atoms)=>atoms.map(atom=>({atom}));
 assert.deepEqual(economicEffects(objects('origin'),objects('improvement'),'origin'),{
  supported:['improvement'],added:['improvement'],removed:[]});
 assert.deepEqual(economicEffects(objects('improvement'),objects('origin'),'origin'),{
  supported:[],added:[],removed:['improvement']});
 assert.deepEqual(economicEffects(objects('improvement'),objects('positive-fallback'),'origin'),{
  supported:['positive-fallback'],added:['positive-fallback'],removed:['improvement']});
 assert.deepEqual(economicEffects(objects('a'),objects('a','b'),null),{
  supported:['a','b'],added:['b'],removed:[]});
});

test('only signed no-change establishment and restatements can precede a first quote',()=>{
 assert(isNeutralPrefixCut('establish',0,'no-measured-change','0/1'));
 assert(isNeutralPrefixCut('restatement',1,'no-measured-change','0/1'));
 for(const [operation,index,comparison,difference] of [
  ['establish',1,'no-measured-change','0/1'],['grow',1,'no-measured-change','0/1'],
  ['correction',1,'no-measured-change','0/1'],['establish',0,'improvement','0/1'],
  ['restatement',1,'no-measured-change','7/3']
 ]) assert(!isNeutralPrefixCut(operation,index,comparison,difference));
});
