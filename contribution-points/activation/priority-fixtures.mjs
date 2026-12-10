import {generateKeyPairSync, sign} from 'node:crypto';
import {createFixtureBoundary, digest, expectedContext, realm, sealTerminal} from '../checker-capture/boundary.mjs';
import {installFictionalTrust, PROFILE, purposes, REALM, sigMessage, supportHash} from '../scoring-completion-rc/scoring/wire.mjs';
import {createPriorityReview, lane, priorityDigest} from './priority.mjs';

export const id = name => `fixture:priority-${name}`;
export const utc = hour => `2026-01-01T${String(hour).padStart(2, '0')}:00:00.000Z`;
export const mark = value => priorityDigest('fixture', value);
export const alpha = id('alpha'), beta = id('beta');
export const oldPolicy = id('historical-policy'), successorPolicy = id('replacement-policy');
const config = Object.fromEntries(['checker', 'guard', 'toolchain', 'compilerOptions', 'catalogue', 'axiomPolicy', 'placeholderPolicy']
  .map(k => [k, Buffer.from(`fictional ${k}`)]));
const modules = [{name: 'Fixture.Root', locator: 'fictional/fixture', bytes: Buffer.from('local fixture module'), parents: []}];

export function fixtures(tag, component = mark(`${tag} shared semantic cell`)) {
  const scope = id(`${tag}-scope`), effectId = id(`${tag}-ledger`), residualId = id(`${tag}-residual`);
  const atom = mark(`${tag} exact shared atom`), residual = mark(`${tag} separate residual component`);
  const residualAtom = mark(`${tag} exact residual atom`), alias = mark(`${tag} alternative representation`);
  const owner = id('scope-owner'), allocator = id('independent-allocation'), frame = id('checked-frame');
  const privateKeys = {}, keys = {};
  for (const purpose of purposes) {
    const pair = generateKeyPairSync('ed25519');
    privateKeys[purpose] = pair.privateKey;
    keys[purpose] = pair.publicKey.export({format: 'der', type: 'spki'}).toString('base64');
  }
  const trust = {profile: PROFILE, realm: REALM, keys};
  const review = createPriorityReview(installFictionalTrust(trust, () => null));
  function envelope(purpose, body) {
    const priority = {profile: PROFILE, realm: REALM, lane, scope, ...body};
    return {purpose, body: priority, signature: sign(null, sigMessage(purpose, priority), privateKeys[purpose]).toString('base64')};
  }
  const evidence = {}, captures = {}, populations = {}, correctionEvidence = {};
  function record(purpose, body) {
    const signed = envelope(purpose, body);
    const ref = priorityDigest(purpose, signed.body);
    evidence[ref] = signed;
    return ref;
  }
  async function occurrence(name, {
    filed = 1, checked = 2, available = checked, discovered = filed, github = false, participant = alpha,
    parent = id(`${name}-parent`), member = id(`${name}-member`), revision = id(`${name}-revision`),
    event = id(`${name}-source-event`), submitted = `fictional submitted ${name}`, context = mark(`${name} submission context`),
    relation = 'first', predecessor = null, verdict = 'accepted', effects = [component], eligibility = 'eligible',
    missing = false, checkedMember = member,
  } = {}) {
    const candidate = id(name), attempt = id(`${name}-attempt`), bytes = Buffer.from(submitted);
    const content = digest(bytes);
    const receipt = missing ? null : record(github ? 'registry' : 'receipt', {channel: github ? 'github' : 'site', candidate,
      parent, member, participant, revision, content, context, event, occurredAt: utc(filed), availableAt: utc(discovered), relation, predecessor});
    const observation = {attempt, parent, member: checkedMember, submitted: bytes, actualInput: Buffer.from(`checked wrapper ${name}`),
      loadedModules: modules, configuration: config, observation: Buffer.from(`fictional observed ${name}`), declaration: 'Fixture.root',
      proposition: 'Fixture.target', kind: 'proof', completeness: 'bounded-complete', sourceScope: 'emulated-loaded-inventory'};
    const input = digest(observation.actualInput);
    const end = {attempt, parent, member: checkedMember, realm, epoch: 1, guard: 'ok', axioms: 'ok', mode: 'proof',
      verdict: verdict === 'unresolved' ? 'timeout' : verdict, checked: input};
    const terminal = sealTerminal(end);
    const boundary = createFixtureBoundary({epoch: 1, enabled: true, expected: [{realm, epoch: 1, attempt, parent, member: checkedMember,
      declaration: observation.declaration, proposition: observation.proposition, kind: observation.kind, sourceScope: observation.sourceScope,
      guardedRoot: observation.declaration, expectedContext: expectedContext(observation), expectedObservation: digest(observation.observation),
      expectedTerminals: [terminal]}]});
    const capture = await boundary.release(boundary.terminal(end), boundary.observe(observation), async () => true);
    const captureHash = priorityDigest('capture', capture);
    captures[captureHash] = capture;
    const checkedRef = record('checker', {candidate, parent, member: checkedMember, content, context, receipt, input, attempt, terminal,
      verdict, checkedAt: utc(checked), availableAt: utc(available), capture: captureHash, nativeReceipt: capture.receipt ?? null,
      terminalDetails: {epoch: end.epoch, guard: end.guard, axioms: end.axioms, mode: end.mode}});
    const reviewRef = record('transition', {candidate, check: checkedRef, effects, eligibility,
      basis: mark([candidate, effects, eligibility]), availableAt: utc(available)});
    return {candidate, receipt, check: checkedRef, review: reviewRef};
  }
  function evaluate(entries, {hour = 12, complete = true, effect = component,
    claims = entries.map(e => e.receipt).filter(Boolean)} = {}) {
    const cut = utc(hour);
    const population = envelope('population', {cut, effect, availableAt: cut, coverage: complete ? 'complete' : 'partial', entries,
      receiptClaims: claims, coverageRoot: mark(['fictional independent scope census', scope, entries]), clockBasis: mark('fixture clocks')});
    populations[priorityDigest('population', population.body)] = population;
    return review.evaluate({effect, scope, cut, population, evidence, captures});
  }
  function booking(effect, bookedAtom, participant, amount) {
    const quote = {effect_id: effect, frame_id: frame, policy_id: oldPolicy, scope, revision: id(`${tag}-booked`),
      operation: 'establish', baseline: '0/1', successor: amount, delta: amount, atoms: [bookedAtom], supported_atoms: [bookedAtom],
      prior_quote_id: null, before_state: null, after_state: mark([effect, 'initial booking']), quote_id: `${effect}-book-quote`,
      purpose: 'fictional-nonposting', source: 'independent-typed-arithmetic-controls'};
    const command = Object.fromEntries(['effect_id', 'frame_id', 'policy_id', 'scope', 'revision', 'quote_id', 'operation'].map(k => [k, quote[k]]));
    Object.assign(command, {command_id: `${effect}-book`, owner_authority: owner, allocation_authority: allocator,
      quote_sha256: supportHash(quote), expected_predecessor: null, support_status: 'accrued', allocations: {[participant]: amount}});
    return {quote, command};
  }
  function makeCorrection(decision, {booked = booking(effectId, atom, beta, '7/3'), changedPolicy = false,
    retained = [], oldOverride = {}, priceOverride = {}, approvalOverride = {}, revisionSuffix = 'correct'} = {}) {
    const old = envelope('current', {component, protected: false, effectId, frame, head: booked.command.command_id,
      priorQuote: booked.quote.quote_id, ledgerPolicy: oldPolicy, valuationPolicy: oldPolicy, credited: beta, owner,
      original: decision.contenders?.find(x => x.participant === beta)?.original ?? null,
      allocationAuthority: allocator, beforeState: booked.quote.after_state, atoms: [atom], supported: [atom],
      reservationBasis: mark('independent stable reservation'), status: 'accrued', disputedExact: '7/3',
      allocations: booked.command.allocations, retained, availableAt: utc(4), ...oldOverride});
    const pricing = envelope('policy', {decision: priorityDigest('decision', decision), booked: priorityDigest('current', old.body),
      previous: oldPolicy, replacement: changedPolicy ? successorPolicy : oldPolicy, generalRule: mark('fixture general rule'),
      mode: changedPolicy ? 'entitlement-replacement' : 'ownership-only', replacementExact: changedPolicy ? '13/5' : '7/3',
      availableAt: decision.cut, ...priceOverride});
    const proposal = review.proposeCorrection(decision, {booked: old, pricing, commandId: id(`${tag}-${revisionSuffix}`), revision: id(`${tag}-${revisionSuffix}-revision`)});
    const signed = envelope('tail', {proposal: priorityDigest('correction', proposal), authorityBasis: mark('independent correction authority'),
      availableAt: utc(13), ...approvalOverride});
    const packet = review.authorizeCorrection(proposal, signed);
    correctionEvidence[packet.approval] = {booked: old, pricing, approval: signed, packet};
    return packet;
  }
  return {scope, effectId, residualId, frame, owner, atom, alias, component, residual, residualAtom,
    review, record, envelope, evidence, captures, occurrence, evaluate, booking, makeCorrection,
    witness: () => ({trust, evidence, captures, populations, correctionEvidence})};
}
