import assert from 'node:assert/strict';
import test from 'node:test';
import {createFixtureBoundary, digest, expectedContext, realm, sealTerminal} from './boundary.mjs';

const configuration = Object.fromEntries(['checker', 'guard', 'toolchain', 'compilerOptions', 'catalogue', 'axiomPolicy', 'placeholderPolicy']
  .map(k => [k, Buffer.from(`fixture ${k}`)]));
const observation = {
  attempt:'fixture:attempt', parent:'fixture:request', member:'fixture:member',
  submitted:Buffer.from('fixture source'), actualInput:Buffer.from('fixture exact transformed input'),
  loadedModules:[{name:'fixture.root',locator:'fixtures/root',bytes:Buffer.from('fixture loaded module'),parents:[]}],
  configuration, observation:Buffer.from('fixture exact checked observation'),
  declaration:'fixture.root', proposition:'fixture.target', kind:'proof',
  completeness:'bounded-complete', sourceScope:'emulated-loaded-inventory',
};
const accepted = {attempt:observation.attempt,parent:observation.parent,member:observation.member,realm,
  epoch:1,guard:'ok',axioms:'ok',verdict:'accepted',mode:'proof',checked:digest(observation.actualInput)};
function commission({enabled = true, terminal = accepted} = {}) {
  return createFixtureBoundary({epoch:1, enabled, expected:[{
    realm, epoch:1, attempt:observation.attempt,parent:observation.parent,member:observation.member,
    declaration:observation.declaration, proposition:observation.proposition, kind:observation.kind,
    sourceScope:observation.sourceScope, guardedRoot:observation.declaration, expectedContext:expectedContext(observation),
    expectedObservation:digest(observation.observation), expectedTerminals:[sealTerminal(terminal)],
  }]});
}

test('current terminal releases one exact local observation and gives no scorer authority', async () => {
  const boundary = commission();
  const terminal = boundary.terminal(accepted), candidate = boundary.observe(observation);
  const result = await boundary.release(terminal, candidate, async () => true);
  assert.equal(result.status, 'LOCAL-RESEARCH');
  assert.equal(result.baseVerdict, 'accepted');
  assert.equal(result.observation.actualInput, digest(observation.actualInput));
  assert.equal(result.loadedAuthority, false);
  assert.equal(result.portableAuthority, false);
  assert.equal(result.points, null);
  assert.equal((await boundary.release(terminal, candidate, assert.fail)).status, 'EXACT-REPLAY');
  assert.deepEqual(boundary.metrics(), {observed:1, optionalDispatches:1});
});

test('changed member, actual context, nonterminal, refused guard and oversized observation cannot dispatch', async () => {
  const boundary = commission();
  const terminal = boundary.terminal(accepted);
  assert.equal((await boundary.release(null, boundary.observe(observation), assert.fail)).status, 'HOLD');
  for (const invalid of [
    {...observation, member:'fixture:other'},
    {...observation, actualInput:Buffer.from('different transformed bytes')},
    {...observation, loadedModules:[{...observation.loadedModules[0],bytes:Buffer.from('different module')}]},
    {...observation, observation:Buffer.alloc(131073)},
  ]) {
    assert.equal(boundary.observe(invalid).status, 'HOLD');
  }
  const refused = {...accepted, guard:'failed', verdict:'rejected'};
  const failed = commission({terminal:refused});
  const result = await failed.release(failed.terminal(refused), failed.observe(observation), assert.fail);
  assert.equal(result.baseVerdict, 'rejected');
  assert.equal(result.status, 'HOLD');
});

test('optional worker failure, disablement and withdrawal leave the original terminal outcome intact', async () => {
  const disabled = commission({enabled:false});
  assert.equal(disabled.observe(observation), null);
  assert.equal((await disabled.release(disabled.terminal(accepted), null, assert.fail)).status, 'DISABLED');
  assert.deepEqual(disabled.metrics(), {observed:0, optionalDispatches:0});
  const boundary = commission();
  const terminal = boundary.terminal(accepted), candidate = boundary.observe(observation);
  const result = await boundary.release(terminal, candidate, async () => { throw new Error('fictional optional worker failure'); });
  assert.equal(result.status, 'HOLD');
  assert.equal(result.baseVerdict, 'accepted');
  const withdrawn = await boundary.release(terminal, candidate, async () => {
    boundary.withdraw(observation.attempt);
    return true;
  });
  assert.equal(withdrawn.status, 'HOLD');
  assert.equal(withdrawn.baseVerdict, 'accepted');
  assert.equal(boundary.rely(observation.attempt), null);
});

test('only a current bound rejected terminal supplies independent rejection evidence without dispatch', async () => {
  const rejected = {...accepted, verdict:'rejected'};
  const boundary = commission({terminal:rejected});
  const terminal = boundary.terminal(rejected), candidate = boundary.observe(observation);
  const exact = await boundary.release(terminal, candidate, assert.fail);
  assert.equal(exact.status, 'HOLD');
  assert.deepEqual(exact.rejection, {terminal:sealTerminal(rejected), submitted:digest(observation.submitted)});
  assert.equal(exact.receipt, undefined);
  assert.equal((await boundary.release(terminal, null, assert.fail)).rejection, undefined);
  boundary.advance(2);
  assert.equal((await boundary.release(terminal, candidate, assert.fail)).rejection, undefined);
  assert.deepEqual(boundary.metrics(), {observed:1, optionalDispatches:0});
});
