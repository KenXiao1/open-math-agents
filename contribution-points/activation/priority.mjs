import {sealTerminal} from '../checker-capture/boundary.mjs';
import {cmp, compare, eq, fields, hex, need, read, sub, zero} from '../fractional/arith.mjs';
import {authenticInstallation, canonical, hash, supportHash} from '../scoring-completion-rc/scoring/wire.mjs';

export const lane = 'lts.original-submission-priority/1';
export const priorityDigest = (kind, body) => hash(`${lane}/${kind}`, body);
const receiptPurposes = {site: 'receipt', github: 'registry'};
const fixtureId = x => typeof x === 'string' && /^fixture:priority-[a-z0-9:-]{1,100}$/.test(x);
const order = x => typeof x === 'string' && /^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x)
  && Number.isFinite(Date.parse(x)) && new Date(x).toISOString() === x;
const same = (left, right) => canonical(left) === canonical(right);
const refs = xs => Array.isArray(xs) && xs.length <= 64 && xs.every(hex) && new Set(xs).size === xs.length;
const positive = q => compare(q, zero) > 0;
const format = ([n, d]) => `${n}/${d}`;
const parse = x => {
  need(typeof x === 'string' && /^\d{1,36}\/\d{1,36}$/.test(x), 'expected exact nonnegative rational');
  const [n, d] = x.split('/');
  return read({n, d});
};
const held = (reason, recognized = []) => ({status: 'HOLD', reason, recognized, posting: false});

export function createPriorityReview(installation) {
  need(authenticInstallation(installation), 'installed independent fixture keys required');
  const decisions = new WeakSet();
  const proposals = new WeakSet();
  function readAttestation(purpose, envelope) {
    const body = installation.check(purpose, envelope);
    need(body.lane === lane, 'priority attestation domain mismatch');
    return body;
  }

  function evaluate({effect, scope, cut, population, evidence, captures}) {
    need(hex(effect) && fixtureId(scope) && order(cut), 'invalid priority scope or evidence cut');
    const known = readAttestation('population', population);
    need(known.effect === effect && known.scope === scope && known.cut === cut && order(known.availableAt)
      && known.availableAt <= cut && ['complete', 'partial'].includes(known.coverage)
      && hex(known.coverageRoot) && hex(known.clockBasis) && refs(known.receiptClaims) && Array.isArray(known.entries)
      && known.entries.length <= 64, 'unbound priority population');
    const candidateIds = new Set();
    for (const entry of known.entries) {
      need(fields(entry, ['candidate', 'receipt', 'check', 'review']) && fixtureId(entry.candidate)
        && [entry.receipt, entry.check, entry.review].every(x => x === null || hex(x))
        && !candidateIds.has(entry.candidate), 'invalid or duplicate priority candidate');
      candidateIds.add(entry.candidate);
    }
    function lookup(purpose, ref) {
      const attestation = readAttestation(purpose, evidence[ref]);
      need(priorityDigest(purpose, attestation) === ref && order(attestation.availableAt)
        && attestation.availableAt <= cut && attestation.scope === scope, 'unbound or unavailable priority evidence');
      return attestation;
    }

    const eventClaims = new Map();
    const revisionClaims = new Map();
    const revisionOriginals = new Map();
    function exactClaim(claims, key, value) {
      const existing = claims.get(key);
      need(existing === undefined || existing === value, 'conflicting authenticated source event or revision');
      claims.set(key, value);
    }
    function original(ref, chain = []) {
      need(chain.length < 16 && !chain.includes(ref), 'receipt revision chain unavailable');
      const purpose = evidence[ref]?.purpose;
      need(Object.values(receiptPurposes).includes(purpose), 'original channel receipt unavailable');
      const receipt = lookup(purpose, ref);
      const {channel, candidate, parent, member, participant, revision, content, context, event, occurredAt,
        availableAt, relation, predecessor} = receipt;
      need(Object.hasOwn(receiptPurposes, channel) && receiptPurposes[channel] === purpose
        && [candidate, parent, member, participant, revision, event].every(fixtureId)
        && hex(content) && hex(context) && order(occurredAt) && occurredAt <= availableAt, 'unbound original source receipt');
      exactClaim(eventClaims, canonical([channel, event, member]), ref);
      const revisionKey = canonical([channel, parent, member, revision]);
      exactClaim(revisionClaims, revisionKey, canonical([participant, content, context]));
      if (relation !== 'retry') exactClaim(revisionOriginals, revisionKey, ref);
      if (relation === 'first') {
        need(predecessor === null, 'original filing predecessor conflict');
        return {receipt, orderRef: ref, occurredAt};
      }
      need(['retry', 'revision'].includes(relation) && hex(predecessor), 'receipt revision predecessor unavailable');
      const previous = original(predecessor, [...chain, ref]);
      need(['channel', 'parent', 'member', 'participant'].every(key => receipt[key] === previous.receipt[key])
        && previous.receipt.occurredAt < occurredAt, 'receipt lineage or ordering conflict');
      const identical = content === previous.receipt.content && context === previous.receipt.context;
      need(identical === (relation === 'retry'), 'changed exact input cannot be an identical retry');
      if (!identical) need(revision !== previous.receipt.revision, 'changed revision identity conflict');
      return identical ? {...previous, receipt} : {receipt, orderRef: ref, occurredAt};
    }

    const recognized = [], accepted = [], unresolved = [], rejectedOrigins = new Set();
    const ineligibleOrigins = new Set();
    const claimed = new Map(), dispositions = new Set();
    let receiptIssue = null;
    for (const ref of known.receiptClaims) {
      try {
        claimed.set(ref, original(ref));
      } catch (error) {
        const unverified = error.message.includes('attestation') || error.message === 'original channel receipt unavailable';
        if (!unverified) receiptIssue = 'conflicting-authenticated-receipts';
        else receiptIssue ??= 'unverified-original-receipt';
      }
    }
    for (const entry of known.entries) {
      let bound;
      try {
        bound = original(entry.receipt);
        need(claimed.has(entry.receipt) && bound.receipt.candidate === entry.candidate, 'receipt occurrence mismatch');
        dispositions.add(entry.receipt);
      } catch (error) {
        bound = undefined;
        if (error.message === 'conflicting authenticated source event or revision') receiptIssue = 'conflicting-authenticated-receipts';
      }
      let executableRetry = entry.check === null;
      try {
        const check = lookup('checker', entry.check);
        need(check.candidate === entry.candidate && order(check.checkedAt) && check.checkedAt <= check.availableAt
          && [check.parent, check.member, check.attempt].every(fixtureId)
          && [check.content, check.context, check.input, check.terminal].every(hex)
          && ['accepted', 'rejected', 'unresolved'].includes(check.verdict), 'unbound checked member');
        if (bound) {
          need(['parent', 'member', 'content', 'context'].every(key => check[key] === bound.receipt[key])
            && check.receipt === entry.receipt && bound.receipt.occurredAt <= check.checkedAt,
          'checked attempt does not match the filed member');
        }
        const capture = captures[check.capture];
        if (check.verdict === 'rejected' && bound) {
          const detail = check.terminalDetails;
          need(capture?.status === 'HOLD' && capture.baseVerdict === 'rejected' && capture.nonposting === true
            && capture.reason === 'exact fictional rejected terminal'
            && fields(capture.rejection, ['terminal', 'submitted'])
            && capture.rejection.terminal === check.terminal && capture.rejection.submitted === check.content
            && check.nativeReceipt === null && priorityDigest('capture', capture) === check.capture
            && fields(detail, ['epoch', 'guard', 'axioms', 'mode']) && Number.isSafeInteger(detail.epoch) && detail.epoch > 0
            && detail.guard === 'ok' && detail.axioms === 'ok' && ['proof', 'disproof', 'reduction', 'value'].includes(detail.mode)
            && sealTerminal({attempt: check.attempt, parent: check.parent, member: check.member,
              ...detail, verdict: 'rejected', checked: check.input}) === check.terminal,
          'trusted capture does not bind a conclusive rejected terminal');
          rejectedOrigins.add(bound.orderRef);
          continue;
        }
        executableRetry = check.verdict === 'unresolved';
        need(check.verdict === 'accepted', 'member not verified');
        const observation = capture?.observation;
        need(capture?.status === 'LOCAL-RESEARCH' && capture.baseVerdict === 'accepted'
          && capture.nonposting === true && capture.loadedAuthority === false && capture.portableAuthority === false
          && hex(capture.receipt) && capture.receipt === check.nativeReceipt && priorityDigest('capture', capture) === check.capture
          && observation?.attempt === check.attempt && observation.parent === check.parent && observation.member === check.member
          && observation.submitted === check.content && observation.actualInput === check.input
          && sealTerminal({attempt: observation.attempt, parent: observation.parent, member: observation.member,
            epoch: observation.epoch, guard: 'ok', axioms: 'ok', verdict: 'accepted', mode: observation.kind, checked: check.input}) === check.terminal,
        'trusted capture does not bind the exact checked input');
        const reviewed = lookup('transition', entry.review);
        need(reviewed.check === entry.check && reviewed.candidate === entry.candidate && refs(reviewed.effects)
          && hex(reviewed.basis) && reviewed.availableAt >= check.availableAt
          && ['eligible', 'ineligible', 'unresolved'].includes(reviewed.eligibility), 'independent effect comparison unavailable');
        const verified = {candidate: entry.candidate, check: entry.check, review: entry.review, effects: [...reviewed.effects]};
        recognized.push(verified);
        if (!reviewed.effects.includes(effect)) continue;
        if (reviewed.eligibility === 'ineligible') {
          if (bound) ineligibleOrigins.add(bound.orderRef);
          continue;
        }
        need(reviewed.eligibility === 'eligible', 'applicable eligibility unresolved');
        if (bound) accepted.push({candidate: entry.candidate, participant: bound.receipt.participant,
          occurredAt: bound.occurredAt, original: bound.orderRef, receipt: entry.receipt, check: entry.check, review: entry.review});
        else unresolved.push({occurredAt: null, resolvedBy: null});
      } catch {
        unresolved.push({occurredAt: bound?.occurredAt ?? null, resolvedBy: executableRetry ? bound?.orderRef : null});
      }
    }
    recognized.sort((a, b) => cmp(a.candidate, b.candidate));
    if (known.coverage !== 'complete') return held('incomplete-priority-population', recognized);
    if (receiptIssue) return held(receiptIssue, recognized);
    const unique = [...new Set(accepted.map(x => x.original))];
    if ([...claimed].some(([ref, filing]) => !dispositions.has(ref) && !unique.includes(filing.orderRef))) {
      return held('original-receipt-disposition-missing', recognized);
    }
    const conflicting = id => rejectedOrigins.has(id) || ineligibleOrigins.has(id);
    const uncontested = unique.filter(id => !conflicting(id));
    const contenders = uncontested.map(id => accepted.filter(x => x.original === id)
      .sort((a, b) => Number(b.receipt === id) - Number(a.receipt === id) || cmp(a.receipt, b.receipt))[0]);
    contenders.sort((a, b) => cmp(a.occurredAt, b.occurredAt));
    const first = contenders[0];
    const affectsFirst = candidate => !first || candidate.occurredAt <= first.occurredAt;
    if (accepted.some(x => rejectedOrigins.has(x.original) && affectsFirst(x))) return held('conflicting-independent-checks', recognized);
    if (accepted.some(x => ineligibleOrigins.has(x.original) && affectsFirst(x))) return held('conflicting-independent-eligibility', recognized);
    if (unresolved.some(x => !uncontested.includes(x.resolvedBy) && (x.occurredAt === null || affectsFirst(x)))) return held('unresolved-earlier-or-unordered-candidate', recognized);
    if (!first) return held('no-eligible-candidate', recognized);
    if (contenders[1]?.occurredAt === first.occurredAt) return held('unresolved-order-tie', recognized);
    const result = Object.freeze({status: 'FIXTURE-PRIORITY', posting: false, effect, scope, cut, installation: installation.id,
      population: priorityDigest('population', known), winner: first, contenders: Object.freeze(contenders.map(x => Object.freeze(x))), recognized: Object.freeze(recognized.map(x =>
        Object.freeze({...x, effects: Object.freeze(x.effects)})))});
    decisions.add(result);
    return result;
  }

  function proposeCorrection(decision, {booked, pricing, commandId, revision}) {
    need(decisions.has(decision), 'independently reviewed exact fixture priority required');
    const old = readAttestation('current', booked);
    const policy = readAttestation('policy', pricing);
    need(old.scope === decision.scope && old.component === decision.effect && old.protected === false
      && [old.effectId, old.frame, old.head, old.priorQuote, old.ledgerPolicy, old.valuationPolicy, old.credited, old.owner,
        old.allocationAuthority, commandId, revision].every(fixtureId)
      && hex(old.beforeState) && refs(old.atoms) && refs(old.supported) && old.supported.length > 0
      && old.supported.every(x => old.atoms.includes(x)) && hex(old.reservationBasis)
      && decision.contenders.some(x => x.participant === old.credited && x.original === old.original)
      && old.credited !== decision.winner.participant && ['accrued', 'partial', 'reaffirmed'].includes(old.status)
      && order(old.availableAt) && old.availableAt <= decision.cut,
    'booked disputed component or accounting predecessor unavailable');
    const decisionRef = priorityDigest('decision', decision);
    const bookedRef = priorityDigest('current', old);
    need(policy.scope === decision.scope && policy.decision === decisionRef && policy.booked === bookedRef && policy.previous === old.valuationPolicy
      && fixtureId(policy.replacement) && hex(policy.generalRule) && order(policy.availableAt) && decision.cut <= policy.availableAt
      && ['ownership-only', 'entitlement-replacement'].includes(policy.mode), 'exact distinguished correction policy unavailable');
    const reversed = parse(old.disputedExact), replacement = parse(policy.replacementExact);
    need(positive(reversed) && positive(replacement)
      && (policy.mode === 'ownership-only' ? policy.previous === policy.replacement && eq(reversed, replacement)
        : policy.previous !== policy.replacement), 'ownership and cross-policy replacement have distinct valuation requirements');
    need(same(old.allocations, {[old.credited]: format(reversed)}),
      'disputed component must have independently detachable booked lots');
    need(Array.isArray(old.retained) && old.retained.length <= 16
      && old.retained.every(x => fields(x, ['effect', 'head']) && fixtureId(x.effect) && fixtureId(x.head) && x.effect !== old.effectId)
      && new Set(old.retained.map(x => x.effect)).size === old.retained.length, 'invalid independently useful residual effect references');
    const after = {[decision.winner.participant]: format(replacement)};
    const audit = {decision: decisionRef, evidenceCut: decision.cut, population: decision.population,
      installation: decision.installation, booked: bookedRef, pricing: priorityDigest('policy', policy), pricingAt: policy.availableAt, component: old.component,
      credited: old.credited, rightful: decision.winner.participant, reservationBasis: old.reservationBasis,
      original: decision.winner.original, displacedOriginal: old.original, mode: policy.mode,
      historicalPolicy: policy.previous, replacementPolicy: policy.replacement, rule: policy.generalRule,
      exactReversed: format(reversed), exactReplacement: format(replacement), retained: old.retained,
      oldAllocations: old.allocations, exactCollectiveDelta: format(sub(replacement, reversed))};
    const quote = {effect_id: old.effectId, frame_id: old.frame, policy_id: old.ledgerPolicy, scope: old.scope,
      revision, operation: 'correction', baseline: format(reversed), successor: format(replacement),
      delta: audit.exactCollectiveDelta, atoms: [...old.atoms].sort(), supported_atoms: [...old.supported].sort(),
      prior_quote_id: old.priorQuote, before_state: old.beforeState, after_state: priorityDigest('corrected-state', audit),
      quote_id: `${commandId}-quote`, purpose: 'fictional-nonposting', source: 'independent-typed-arithmetic-controls',
      priority_correction: audit};
    const command = Object.fromEntries(['effect_id', 'frame_id', 'policy_id', 'scope', 'revision', 'quote_id', 'operation']
      .map(k => [k, quote[k]]));
    Object.assign(command, {command_id: commandId, owner_authority: old.owner, allocation_authority: old.allocationAuthority,
      quote_sha256: supportHash(quote), expected_predecessor: old.head, support_status: old.status === 'partial' ? 'partial' : 'accrued', allocations: after});
    const proposal = {quote, command};
    proposals.add(proposal);
    return deepFreeze(proposal);
  }

  function authorizeCorrection(proposal, approval) {
    need(proposals.has(proposal), 'exact locally derived correction proposal required');
    const approved = readAttestation('tail', approval);
    const exact = priorityDigest('correction', proposal);
    need(approved.proposal === exact && approved.scope === proposal.command.scope && hex(approved.authorityBasis)
      && order(approved.availableAt) && approved.availableAt >= proposal.quote.priority_correction.pricingAt,
    'independent exact correction approval unavailable');
    return deepFreeze({proposal, approval: priorityDigest('tail', approved), authorityBasis: approved.authorityBasis});
  }
  return Object.freeze({evaluate, proposeCorrection, authorizeCorrection});
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
