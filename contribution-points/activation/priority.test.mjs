import assert from 'node:assert/strict';
import test from 'node:test';
import {alpha, beta, fixtures, id, mark, utc} from './priority-fixtures.mjs';

const winner = (result, candidate, hour) => {
  assert.equal(result.status, 'FIXTURE-PRIORITY');
  assert.equal(result.posting, false);
  assert.equal(result.winner.candidate, id(candidate));
  assert.equal(result.winner.occurredAt, utc(hour));
};

test('original eligible receipt prevails across channels, expedite, merge and availability order', async () => {
  const f = fixtures('delayed');
  const earlier = await f.occurrence('ordinary', {checked: 8, available: 9});
  const later = await f.occurrence('expedited', {filed: 2, checked: 3, github: true, participant: beta});
  const asKnown = f.evaluate([later, {...earlier, check: null, review: null}], {hour: 5});
  assert.equal(asKnown.reason, 'unresolved-earlier-or-unordered-candidate');
  assert.deepEqual(asKnown.recognized.map(x => x.candidate), [later.candidate]);
  winner(f.evaluate([later, earlier]), 'ordinary', 1);
  assert.deepEqual(f.evaluate([earlier, later]).winner, f.evaluate([later, earlier]).winner);
  assert.equal(f.evaluate([earlier, later], {complete: false}).reason, 'incomplete-priority-population');
});

test('identical retry preserves original order and a changed revision obtains its own', async () => {
  const f = fixtures('retry');
  const parent = id('same-parent'), member = id('same-member'), context = mark('exact context');
  const prior = await f.occurrence('initial', {parent, member, context, submitted: 'initial exact content', checked: 3, verdict: 'unresolved'});
  const rival = await f.occurrence('rival', {filed: 2, checked: 4, participant: beta});
  const retry = await f.occurrence('same-retry', {parent, member, context, submitted: 'initial exact content', filed: 5,
    checked: 6, relation: 'retry', predecessor: prior.receipt});
  winner(f.evaluate([rival, prior, retry]), 'same-retry', 1);
  const invalidClaim = await f.occurrence('changed-retry', {parent, member, context, filed: 5, checked: 6, relation: 'retry',
    predecessor: prior.receipt});
  assert.equal(f.evaluate([rival, invalidClaim]).reason, 'conflicting-authenticated-receipts');
  const revision = await f.occurrence('changed-revision', {parent, member, context, filed: 5, checked: 6, relation: 'revision',
    predecessor: prior.receipt});
  winner(f.evaluate([revision, rival]), 'rival', 2);
  const differentContext = await f.occurrence('changed-base', {parent, member, context: mark('changed base'),
    submitted: 'initial exact content', filed: 5, checked: 6, relation: 'retry', predecessor: prior.receipt});
  assert.equal(f.evaluate([rival, differentContext]).reason, 'conflicting-authenticated-receipts');
});

test('conclusive invalid, ineligible and unresolved work have different dispositions', async () => {
  const f = fixtures('eligibility');
  const invalid = await f.occurrence('rejected', {verdict: 'rejected'});
  const ineligible = await f.occurrence('ineligible', {eligibility: 'ineligible'});
  const later = await f.occurrence('verified', {filed: 2, checked: 4, participant: beta});
  const unresolved = await f.occurrence('timeout', {verdict: 'unresolved'});
  winner(f.evaluate([invalid, later]), 'verified', 2);
  winner(f.evaluate([ineligible, later]), 'verified', 2);
  assert.equal(f.evaluate([later, unresolved]).reason, 'unresolved-earlier-or-unordered-candidate');
  assert.equal(f.evaluate([invalid]).reason, 'no-eligible-candidate');
  const laterUnresolved = await f.occurrence('later-timeout', {filed: 5, checked: 6, verdict: 'unresolved'});
  winner(f.evaluate([later, laterUnresolved]), 'verified', 2);
});

test('conflicting signed eligibility for one original holds priority while verified effects survive', async () => {
  const f = fixtures('retry-eligibility-conflict');
  const parent = id('eligible-same-parent'), member = id('eligible-same-member'), context = mark('exact context');
  const filed = {parent, member, context, submitted: 'identical reviewed proof'};
  const earlier = await f.occurrence('ineligible-original', {...filed, checked: 3, eligibility: 'ineligible'});
  const rival = await f.occurrence('eligible-rival', {filed: 2, checked: 4, participant: beta});
  const retry = await f.occurrence('eligible-retry', {...filed, filed: 5, checked: 6, relation: 'retry', predecessor: earlier.receipt});
  winner(f.evaluate([earlier, rival]), 'eligible-rival', 2);
  const expected = [earlier, rival, retry].map(item => item.candidate).sort();
  for (const entries of [[earlier, rival, retry], [retry, rival, earlier]]) {
    const result = f.evaluate(entries);
    assert.equal(result.reason, 'conflicting-independent-eligibility');
    assert.deepEqual(result.recognized.map(item => item.candidate).sort(), expected);
    assert.equal(result.winner, undefined);
  }
  const revision = await f.occurrence('eligible-revision', {parent, member, context, filed: 5, checked: 6,
    relation: 'revision', predecessor: earlier.receipt});
  winner(f.evaluate([earlier, rival, revision]), 'eligible-rival', 2);
  const first = await f.occurrence('uncontested-first', {filed: 0, checked: 1});
  const settled = f.evaluate([earlier, rival, retry, first]);
  winner(settled, 'uncontested-first', 0);
  assert.deepEqual(settled.contenders.map(x => x.candidate), [first.candidate, rival.candidate]);
});

test('independently reviewed overlap, alternative method and additional work retain distinct priority', async () => {
  const f = fixtures('overlap');
  const otherMethod = mark('independently useful alternative method');
  const earlier = await f.occurrence('original-method');
  const later = await f.occurrence('alternative-method', {filed: 2, checked: 3, participant: beta,
    effects: [f.component, otherMethod, f.residual]});
  winner(f.evaluate([earlier, later]), 'original-method', 1);
  winner(f.evaluate([earlier, later], {effect: otherMethod}), 'alternative-method', 2);
  winner(f.evaluate([earlier, later], {effect: f.residual}), 'alternative-method', 2);
});

test('batch member is bound separately; missing original and conflicting clocks hold while facts survive', async () => {
  const f = fixtures('batch');
  const parent = id('batch-parent');
  const member = id('batch-target');
  const sibling = await f.occurrence('sibling', {parent, effects: [f.residual]});
  const exact = await f.occurrence('separate-member', {parent, member, filed: 2, checked: 3});
  const wrongMember = await f.occurrence('wrong-member', {parent, member, checkedMember: id('sibling-member')});
  winner(f.evaluate([sibling, exact]), 'separate-member', 2);
  assert.equal(f.evaluate([wrongMember, exact]).reason, 'unresolved-earlier-or-unordered-candidate');
  const missing = await f.occurrence('missing-original', {missing: true});
  assert.deepEqual(f.evaluate([missing, exact]).recognized.map(x => x.candidate), [missing.candidate, exact.candidate]);
  assert.equal(f.evaluate([missing, exact]).reason, 'unresolved-earlier-or-unordered-candidate');
  const tied = await f.occurrence('tied', {filed: 2, checked: 5, github: true, participant: beta});
  assert.equal(f.evaluate([exact, tied]).reason, 'unresolved-order-tie');
  const event = id('source-event');
  const one = await f.occurrence('event-one', {event, member});
  const two = await f.occurrence('event-two', {event, member, filed: 3, checked: 4});
  assert.equal(f.evaluate([one, two]).reason, 'conflicting-authenticated-receipts');
  const forged = {...f.evidence[exact.receipt], body: {...f.evidence[exact.receipt].body, occurredAt: utc(0)}};
  f.evidence[exact.receipt] = forged;
  assert.equal(f.evaluate([exact]).reason, 'unverified-original-receipt');
});

test('late discovery supports scoped exact approved ownership or cross-policy plans', async () => {
  const f = fixtures('discovery');
  const earlier = await f.occurrence('late-discovered', {checked: 6, discovered: 7, available: 7});
  const later = await f.occurrence('previously-known', {filed: 2, checked: 3, participant: beta});
  assert.equal(f.evaluate([later], {hour: 5, complete: false}).reason, 'incomplete-priority-population');
  const final = f.evaluate([earlier, later]);
  winner(final, 'late-discovered', 1);
  const ownership = f.makeCorrection(final), replacement = f.makeCorrection(final, {changedPolicy: true});
  assert.deepEqual(ownership.proposal.command.allocations, {[alpha]: '7/3'});
  assert.equal(ownership.proposal.quote.delta, '0/1');
  assert.equal(replacement.proposal.quote.delta, '4/15');
  assert.equal(replacement.proposal.quote.priority_correction.exactReversed, '7/3');
  assert.equal(replacement.proposal.quote.priority_correction.exactReplacement, '13/5');
  assert.throws(() => f.makeCorrection(final, {approvalOverride: {proposal: mark('unrelated approval')}}), /exact correction approval/);
  assert.throws(() => f.makeCorrection(final, {approvalOverride: {availableAt: utc(10)}}), /exact correction approval/);
  assert.throws(() => f.makeCorrection(final, {oldOverride: {protected: true}}), /predecessor unavailable/);
  assert.throws(() => f.makeCorrection(final, {oldOverride: {original: mark('unrelated booked filing')}}), /predecessor unavailable/);
  assert.throws(() => f.makeCorrection(final, {oldOverride: {allocations: {[beta]: '9/3'}}}), /independently detachable/);
  assert.throws(() => f.makeCorrection(final, {priceOverride: {replacementExact: '8/3'}}), /distinct valuation requirements/);
  assert.throws(() => f.makeCorrection({...final}), /exact fixture priority/);
});

test('complete claimed receipt census holds omitted originals unless the exact retry accounts for them', async () => {
  const f = fixtures('complete-claims');
  const parent = id('claim-parent'), member = id('claim-member'), context = mark('claim context');
  const earlier = await f.occurrence('earlier-claim', {parent, member, context, submitted: 'exact first filing'});
  const later = await f.occurrence('later-claim', {filed: 2, checked: 3, participant: beta});
  const claims = [earlier.receipt, later.receipt];
  assert.equal(f.evaluate([later], {claims}).reason, 'original-receipt-disposition-missing');
  const retry = await f.occurrence('exact-claim-retry', {parent, member, context, submitted: 'exact first filing',
    filed: 4, checked: 5, relation: 'retry', predecessor: earlier.receipt});
  winner(f.evaluate([later, retry], {claims: [...claims, retry.receipt]}), 'exact-claim-retry', 1);
  const revision = await f.occurrence('material-claim-revision', {parent, member, context, submitted: 'different proof',
    filed: 4, checked: 5, relation: 'revision', predecessor: earlier.receipt});
  assert.equal(f.evaluate([later, revision], {claims: [...claims, revision.receipt]}).reason, 'original-receipt-disposition-missing');
});

test('signed rejection conflicting with accepted proof or timeout remains unresolved', async () => {
  const f = fixtures('rejection-terminal');
  const later = await f.occurrence('later-verified', {filed: 2, checked: 4, participant: beta});
  for (const verdict of ['accepted', 'unresolved']) {
    const earlier = await f.occurrence(`early-${verdict}`, {verdict});
    const report = f.record('checker', {...f.evidence[earlier.check].body, verdict: 'rejected'});
    assert.equal(f.evaluate([{...earlier, check: report}, later]).reason, 'unresolved-earlier-or-unordered-candidate');
  }
});

test('case pricing and assent are bound to scope and to the chronological evidence cut', async () => {
  const f = fixtures('pricing-time');
  const first = await f.occurrence('first-priced', {discovered: 10, checked: 8, available: 10});
  const later = await f.occurrence('late-priced', {filed: 2, checked: 3, participant: beta});
  const decision = f.evaluate([first, later], {hour: 12});
  assert.throws(() => f.makeCorrection(decision, {priceOverride: {scope: id('different-scope')}}), /exact distinguished correction policy/);
  assert.throws(() => f.makeCorrection(decision, {priceOverride: {availableAt: utc(7)}}), /exact distinguished correction policy/);
  assert.throws(() => f.makeCorrection(decision, {priceOverride: {availableAt: utc(14)}}), /exact correction approval/);
  assert.equal(f.makeCorrection(decision, {priceOverride: {availableAt: utc(14)}, approvalOverride: {availableAt: utc(15)}})
    .proposal.quote.priority_correction.pricingAt, utc(14));
});
