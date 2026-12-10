import assert from 'node:assert/strict';
import {alpha, beta, fixtures, id, mark, utc} from './priority-fixtures.mjs';

async function plans(tag, changedPolicy) {
  const f = fixtures(tag);
  const lineage = {parent: id(`${tag}-original-parent`), member: id(`${tag}-original-member`), context: mark(`${tag} original context`)};
  const original = await f.occurrence(`${tag}-original`, {...lineage, checked: 4, verdict: 'unresolved', submitted: 'Fictional original proof'});
  const retry = await f.occurrence(`${tag}-identical-retry`, {...lineage, filed: 6, checked: 7, available: 8,
    submitted: 'Fictional original proof', relation: 'retry', predecessor: original.receipt});
  const later = await f.occurrence(`${tag}-later`, {filed: 2, checked: 3, github: true, participant: beta, effects: [f.component, f.residual]});
  const rejected = await f.occurrence(`${tag}-rejected`, {filed: 0, checked: 1, verdict: 'rejected'});
  const revision = await f.occurrence(`${tag}-material-revision`, {filed: 6, checked: 7, relation: 'revision',
    parent: id(`${tag}-rejected-parent`), member: id(`${tag}-rejected-member`), predecessor: rejected.receipt});
  const asKnown = f.evaluate([rejected, original, later], {hour: 5});
  assert.equal(asKnown.reason, 'unresolved-earlier-or-unordered-candidate');
  assert.deepEqual(asKnown.recognized.map(x => x.candidate), [later.candidate]);
  assert.throws(() => f.review.proposeCorrection(asKnown, {}), /exact fixture priority/);
  const decision = f.evaluate([rejected, original, later, retry]);
  assert.equal(decision.winner.candidate, retry.candidate);
  assert.equal(decision.winner.original, original.receipt);
  assert.equal(decision.winner.occurredAt, utc(1));
  const revised = f.evaluate([rejected, later, revision]);
  assert.equal(revised.winner.candidate, later.candidate);
  assert.equal(revised.contenders.find(c => c.candidate === revision.candidate).occurredAt, utc(6));
  const additional = decision.recognized.find(record => record.candidate === later.candidate);
  assert.deepEqual(additional.effects, [f.component, f.residual]);
  const booked = f.booking(f.effectId, f.atom, beta, '7/3');
  const retained = f.booking(f.residualId, f.residualAtom, beta, '5/7');
  const rival = f.booking(id(`${tag}-duplicate-booking`), f.alias, alpha, '7/3');
  const options = {booked, changedPolicy, retained: [{effect: f.residualId, head: retained.command.command_id}]};
  const correction = f.makeCorrection(decision, options);
  const samePredecessor = f.makeCorrection(decision, {...options, revisionSuffix: 'alternate-correction'});
  return {decision, asKnown, revised, additional, booked, retained, rival, correction, samePredecessor, witness: f.witness(), mappings: [
    {atom: f.atom, component: f.component}, {atom: f.alias, component: f.component}, {atom: f.residualAtom, component: f.residual},
  ]};
}

console.log(JSON.stringify({people: [alpha, beta], ownership: await plans('ownership', false), replacement: await plans('replacement', true)}));
