import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { project, stage } from './replay.mjs';

export const HISTORICAL_WINDOW = Object.freeze({
  start: '2026-11-26T20:50:47Z',
  end: '2026-12-01T20:50:47Z',
});

const cohortId = 'public-github-pr-1-through-8';
const sourceSha256 = '44d5c953f32c5654eb521c5b198380b390e3f7ab358c6672d8f960f446ffabd7';
const sourceBytes = 53_373;
const sourceObservedAt = '2026-12-10T06:27:55Z';
const lastWindowInstant = '2026-12-01T20:50:46.999Z';
const detached = new WeakMap();
const gitHub = 'https://github.com/lefttosolve2/open-math-agents';
const gitHubAPI = 'https://api.github.com/repos/lefttosolve2/open-math-agents';

function readDetached(path) {
  const descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(descriptor);
    if (!stat.isFile() || stat.size !== sourceBytes) throw new Error('Invalid detached historical source');
    const buffer = Buffer.alloc(sourceBytes + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const count = readSync(descriptor, buffer, offset, buffer.length - offset, null);
      if (!count) break;
      offset += count;
    }
    return buffer.subarray(0, offset);
  } finally {
    closeSync(descriptor);
  }
}

// The runtime supplies this path from its local configuration. No request parameter
// can select a file, an alternate source digest or a purportedly complete scope.
export function loadRetainedCohort(path) {
  return loadRetainedCohortBytes(readDetached(path));
}

export function loadRetainedCohortBytes(input) {
  // Snapshot caller-owned bytes before checking both integrity and JSON.
  if (!(input instanceof Uint8Array) || input.length !== sourceBytes) {
    throw new Error('Invalid detached historical source');
  }
  const bytes = Buffer.from(input);
  if (createHash('sha256').update(bytes).digest('hex') !== sourceSha256) {
    throw new Error('Detached historical source did not match its release pin');
  }
  const { envelope } = stage(JSON.parse(bytes.toString('utf8')));
  const { segment } = envelope;
  if (segment.id !== cohortId || segment.realm !== 'public-observation' ||
      segment.window.start !== HISTORICAL_WINDOW.start || segment.window.end !== HISTORICAL_WINDOW.end) {
    throw new Error('Invalid retained historical scope');
  }
  const cohort = Object.freeze({ id: cohortId, window: HISTORICAL_WINDOW });
  const pullRequests = new Set(envelope.events.map(row => row.data.number)).size;
  detached.set(cohort, { envelope, pullRequests });
  return cohort;
}

function evidenceLinks(evidence) {
  return evidence.flatMap(({ source, digest }) => {
    const url = new URL(source);
    const isPublicRepository = source.startsWith(`${gitHub}/`) || source.startsWith(`${gitHubAPI}/`);
    if (!isPublicRepository || url.username || url.password) return [];
    return [{ url: url.href, sha256: digest }];
  });
}

function observation(row) {
  return {
    id: row.id,
    kind: row.kind,
    pullRequest: row.data.number,
    target: row.data.title,
    description: row.data.observation,
    report: row.data.report ?? null,
    eventTime: row.eventTime,
    originalReceiptTime: null,
    verificationTime: null,
    availability: row.availableTime,
    observedAt: row.observedAt,
    scopeRelation: row.scopeRelation,
    proofSha256: row.kind === 'pr-revision' ? row.evidence[0]?.digest ?? null : null,
    sources: evidenceLinks(row.evidence),
  };
}

export function readHistoricalTimeline(cohort, {
  asOf = lastWindowInstant,
  mode = 'retrospective',
  observedBy = mode === 'as-known' ? asOf : sourceObservedAt,
} = {}) {
  const retained = detached.get(cohort);
  if (!retained) throw new Error('Historical cohort has not been loaded from its detached source');
  const { envelope, pullRequests } = retained;
  const result = project(envelope, { asOf, mode, observedBy });
  const events = new Map(result.events.map(row => [row.id, observation(row)]));
  const sources = new Map(envelope.events.map(row => [row.id, row]));
  const cohortObserved = mode === 'retrospective' && Date.parse(observedBy) >= Date.parse(sourceObservedAt);
  return {
    profile: 'lts.historical-timeline-read/1',
    window: HISTORICAL_WINDOW,
    selection: { asOf: result.cut.asOf, mode: result.cut.mode, observedBy: result.cut.observedBy },
    coverage: {
      sourcePopulation: result.segment.coverage,
      precedingFrontier: result.segment.baseline,
      authoritativeOriginalReceipts: 'unverified',
      historicalComparison: 'held',
      valuation: null,
      selectedPullRequests: pullRequests,
      retainedObservations: cohortObserved ? envelope.events.length : null,
      totalWindowPopulation: null,
      explanation: 'This view covers selected public GitHub observations. Original receipts and the full preceding mathematical frontier are unverified.',
    },
    counts: {
      confirmed: result.counts.confirmedEvents,
      preWindow: result.counts.preWindowContextEvents,
      inWindow: result.counts.inWindowEvents,
      undatedOrUnresolved: result.counts.heldEvents,
    },
    timeline: result.chronology.map(({ lo, hi, kind, ids }) => ({
      start: lo, end: hi, chronology: kind, observations: ids.map(id => events.get(id)),
    })),
    held: result.held.map(({ id, reason }) => {
      const row = sources.get(id);
      return { id, reason, pullRequest: row.data.number, sources: evidenceLinks(row.evidence) };
    }),
    provenance: { cohort: cohortId, sourceSha256, projectionSha256: result.cut.sha256 },
  };
}

const selectionKeys = new Set(['asOf', 'mode', 'observedBy']);
const privateResponse = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

// Mount this handler only behind the caller's authorized local/private read boundary.
export function serveHistoricalRead(request, cohort) {
  if (request.method !== 'GET') {
    return Response.json({ error: 'method-not-allowed' }, {
      status: 405,
      headers: { ...privateResponse, Allow: 'GET' },
    });
  }
  if (!detached.has(cohort)) {
    return Response.json({ error: 'historical-source-unavailable' }, { status: 503, headers: privateResponse });
  }
  const query = new URL(request.url).searchParams;
  const values = {};
  for (const [key, value] of query) {
    if (!selectionKeys.has(key) || key in values || value.length > 32) {
      return Response.json({ error: 'invalid-historical-selection' }, { status: 400, headers: privateResponse });
    }
    values[key] = value;
  }
  try {
    return Response.json(readHistoricalTimeline(cohort, values), { headers: privateResponse });
  } catch (error) {
    if (!/^(invalid .* UTC instant|cut outside the half-open replay window|choose as-known or retrospective)$/.test(error.message)) {
      throw error;
    }
    return Response.json({ error: 'invalid-historical-selection' }, { status: 400, headers: privateResponse });
  }
}
