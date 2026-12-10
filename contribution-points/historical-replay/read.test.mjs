import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { HISTORICAL_WINDOW, loadRetainedCohort, loadRetainedCohortBytes, readHistoricalTimeline, serveHistoricalRead } from './read.mjs';

const source = process.env.LTS_HISTORICAL_COHORT;
assert.ok(source, 'Set LTS_HISTORICAL_COHORT to the detached exact events.json');
const cohort = loadRetainedCohort(source);
const rows = result => result.timeline.flatMap(group => group.observations);

await test('closing retrospective view reproduces the scoped counts and source identities', () => {
  const result = readHistoricalTimeline(cohort);
  assert.deepEqual(result.counts, { confirmed: 48, preWindow: 21, inWindow: 27, undatedOrUnresolved: 2 });
  assert.equal(result.coverage.sourcePopulation, 'partial');
  assert.equal(result.coverage.valuation, null);
  assert.equal(result.coverage.selectedPullRequests, 8);
  assert.equal(result.coverage.retainedObservations, 50);
  assert.equal(result.coverage.totalWindowPopulation, null);
  assert.equal(rows(result).filter(row => row.kind === 'pr-landing').length, 7);
  assert.equal(rows(result).filter(row => row.kind === 'pr-closed').length, 1);
  assert.ok(result.held.every(row => row.pullRequest === 6 && row.reason === 'occurrence-time-unresolved'));
  assert.ok(rows(result).every(row => row.originalReceiptTime === null && row.verificationTime === null));
  assert.ok(rows(result).some(row => row.proofSha256 && row.sources.some(source => source.sha256 === row.proofSha256)));
  assert.deepEqual(result, readHistoricalTimeline(cohort));
  assert.deepEqual(result, readHistoricalTimeline(loadRetainedCohortBytes(readFileSync(source))));
});

await test('time selection starts at the selected merge and excludes the upper boundary', () => {
  const start = readHistoricalTimeline(cohort, { asOf: HISTORICAL_WINDOW.start });
  const anchor = start.timeline.at(-1);
  assert.equal(anchor.chronology, 'same-instant-no-priority-inference');
  assert.deepEqual(anchor.observations.map(row => [row.pullRequest, row.kind, row.scopeRelation]),
    [[5, 'pr-revision', 'in-window'], [5, 'pr-landing', 'in-window']]);
  assert.throws(() => readHistoricalTimeline(cohort, { asOf: HISTORICAL_WINDOW.end }), /half-open/);
  assert.throws(() => readHistoricalTimeline(cohort, { asOf: '2026-11-26T20:50:46.999Z' }), /half-open/);
  assert.throws(() => readHistoricalTimeline(cohort, { asOf: '2026-11-31T12:00:00Z' }), /invalid/);
});

await test('HTTP adapter is private GET-only and accepts only replay selection parameters', async () => {
  const endpoint = 'http://127.0.0.1/history';
  const result = await serveHistoricalRead(new Request(endpoint), cohort);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await result.json(), readHistoricalTimeline(cohort));
  assert.equal((await serveHistoricalRead(new Request(endpoint), null)).status, 503);
  assert.equal((await serveHistoricalRead(new Request(endpoint, { method: 'POST' }), cohort)).status, 405);
  for (const search of ['mode=official', 'asOf=2026-12-01T20:50:47Z', 'mode=as-known&mode=retrospective', 'file=other']) {
    const refused = await serveHistoricalRead(new Request(`${endpoint}?${search}`), cohort);
    assert.equal(refused.status, 400);
    assert.deepEqual(await refused.json(), { error: 'invalid-historical-selection' });
  }
});

await test('strict as-known and earlier collection cuts withhold rows and undated holds', () => {
  const result = readHistoricalTimeline(cohort, { mode: 'as-known', observedBy: '2026-12-10T07:00:00Z' });
  assert.deepEqual(result.counts, { confirmed: 0, preWindow: 0, inWindow: 0, undatedOrUnresolved: 0 });
  assert.equal(result.coverage.historicalComparison, 'held');
  assert.equal(result.coverage.retainedObservations, null);
  assert.deepEqual(rows(result), []);
  assert.deepEqual(result.held, []);
  const earlierCollection = readHistoricalTimeline(cohort, { observedBy: '2026-12-10T06:27:54Z' });
  assert.deepEqual(earlierCollection.counts, result.counts);
  assert.equal(earlierCollection.coverage.retainedObservations, null);
});

await test('reads reject forged handles, same-size byte changes and symlinked inputs', () => {
  assert.throws(() => readHistoricalTimeline({ ...cohort }), /has not been loaded/);
  const folder = mkdtempSync(join(tmpdir(), 'lts-historical-timeline-'));
  try {
    const altered = join(folder, 'altered.json');
    const bytes = readFileSync(source);
    bytes[0] ^= 1;
    writeFileSync(altered, bytes);
    assert.throws(() => loadRetainedCohort(altered), /release pin/);
    assert.throws(() => loadRetainedCohortBytes(bytes), /release pin/);
    const link = join(folder, 'link.json');
    symlinkSync(source, link);
    assert.throws(() => loadRetainedCohort(link), { code: 'ELOOP' });
  } finally {
    rmSync(folder, { recursive: true });
  }
});
