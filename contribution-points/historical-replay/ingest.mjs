import { createHash } from 'node:crypto';
import { append, lockedWrite, readCheckpointFile, verifyCheckpoint } from './replay.mjs';

const planKind = 'lts.historical-source-plan/1';
const pageKind = 'lts.historical-source-page/1';
const maxPlanBytes = 256 * 1024;
const maxPageBytes = 1024 * 1024;
const publicKinds = new Set(['pr-open', 'pr-revision', 'pr-landing', 'pr-closed', 'source-observation']);
const gapKinds = new Set(['unavailable', 'withheld', 'unverified']);
const approvals = new WeakMap();
const sha256 = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

function insist(condition, message) {
  if (!condition) throw new Error(message);
}

function pinnedJSON(bytes, expected, limit) {
  insist(bytes instanceof Uint8Array && bytes.length <= limit, 'Unbounded historical source packet');
  insist(sha256(expected) && createHash('sha256').update(bytes).digest('hex') === expected,
    'Historical source packet does not match the approved digest');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

function canonicalInstant(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)) {
    return null;
  }
  const stamp = Date.parse(value);
  const normalized = value.includes('.') ? value : `${value.slice(0, -1)}.000Z`;
  return Number.isFinite(stamp) && new Date(stamp).toISOString() === normalized ? stamp : null;
}

function validRange(range) {
  const start = canonicalInstant(range?.start);
  const end = canonicalInstant(range?.end);
  return start !== null && end !== null && start < end;
}

// The caller obtains approvedPlanSha256 from its separately reviewed intake
// authority. This local function verifies that exact plan, including all gaps.
export function openHistoricalIngest(planBytes, approvedPlanSha256) {
  const plan = pinnedJSON(planBytes, approvedPlanSha256, maxPlanBytes);
  insist(plan.profile === planKind && typeof plan.segment === 'string' && plan.segment.length <= 300 &&
    typeof plan.lane === 'string' && plan.lane.length > 0 && plan.lane.length <= 300 &&
    sha256(plan.initialHead) && validRange(plan.observationRange) &&
    Array.isArray(plan.steps) && plan.steps.length > 0 && plan.steps.length <= 1024, 'Invalid historical source plan');

  let nextInstant = plan.observationRange.start;
  let nextHead = plan.initialHead;
  const heads = new Set([nextHead]);
  for (const [cursor, step] of plan.steps.entries()) {
    insist(step.cursor === cursor && validRange(step.observationRange) && step.observationRange.start === nextInstant &&
      step.before === nextHead && sha256(step.after), 'Invalid historical source range or predecessor');
    if (step.pageSha256 === null) {
      insist(gapKinds.has(step.gap) && step.after === nextHead, 'A declared source gap cannot change the checkpoint');
    } else {
      insist(sha256(step.pageSha256) && step.gap === undefined && !heads.has(step.after), 'Invalid historical page commitment');
      heads.add(step.after);
    }
    nextInstant = step.observationRange.end;
    nextHead = step.after;
  }
  insist(nextInstant === plan.observationRange.end, 'Historical source plan does not cover its declared range');
  const intake = Object.freeze({ lane: plan.lane, planSha256: approvedPlanSha256 });
  approvals.set(intake, plan);
  return intake;
}

function scope(intake, existing) {
  const plan = approvals.get(intake);
  insist(plan, 'Historical intake has no pinned source plan');
  const segment = existing?.envelope?.segment;
  insist(segment?.id === plan.segment && segment.realm === 'public-observation',
    'Historical checkpoint does not match the approved public segment');
  return plan;
}

export function appendHistoricalPage(intake, checkpoint, cursor, pageBytes) {
  const plan = scope(intake, checkpoint);
  const step = Number.isSafeInteger(cursor) && plan.steps[cursor];
  insist(step && step.pageSha256 !== null, 'Historical page is outside the approved available source range');
  const page = pinnedJSON(pageBytes, step.pageSha256, maxPageBytes);
  insist(page.profile === pageKind && page.lane === plan.lane && page.cursor === cursor &&
    page.observationRange?.start === step.observationRange.start && page.observationRange?.end === step.observationRange.end &&
    page.envelope?.segment?.id === plan.segment && page.envelope.segment.realm === 'public-observation' &&
    Array.isArray(page.envelope.events) && page.envelope.events.length > 0 && page.envelope.events.length <= 1000,
    'Historical page does not match the approved lane and range');

  const start = canonicalInstant(step.observationRange.start);
  const end = canonicalInstant(step.observationRange.end);
  for (const row of page.envelope.events) {
    const observed = canonicalInstant(row?.observedAt);
    insist(observed !== null && observed >= start && observed < end && publicKinds.has(row.kind),
      'Historical row is outside the public observation range');
  }
  if (checkpoint.sha256 === step.after) return { checkpoint: verifyCheckpoint(checkpoint), retry: true };
  insist(checkpoint.sha256 === step.before, 'Historical intake checkpoint predecessor changed');
  const next = append(checkpoint, page.envelope, step.before);
  insist(next.sha256 === step.after, 'Historical page did not produce the approved successor checkpoint');
  return { checkpoint: next, retry: false };
}

export function commitHistoricalPage(intake, checkpointPath, cursor, pageBytes) {
  let result;
  lockedWrite(checkpointPath, () => {
    result = appendHistoricalPage(intake, readCheckpointFile(checkpointPath), cursor, pageBytes);
    return result.checkpoint;
  });
  return { sha256: result.checkpoint.sha256, retry: result.retry };
}

export function historicalIntakeCoverage(intake, existing) {
  const plan = scope(intake, existing);
  const checkpoint = verifyCheckpoint(existing);
  const receivedThrough = plan.steps.findLastIndex(step => step.after === checkpoint.sha256);
  insist(receivedThrough !== -1 || checkpoint.sha256 === plan.initialHead, 'Unknown historical intake checkpoint');
  return {
    observationRange: { ...plan.observationRange },
    lane: plan.lane,
    planSha256: intake.planSha256,
    authoritativeSourcePopulation: 'unverified',
    ranges: plan.steps.map((step, index) => ({
      ...step.observationRange,
      status: step.gap ?? (index <= receivedThrough ? 'received' : 'pending'),
    })),
  };
}
