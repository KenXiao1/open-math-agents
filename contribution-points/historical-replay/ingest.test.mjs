import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { appendHistoricalPage, commitHistoricalPage, historicalIntakeCoverage, openHistoricalIngest } from './ingest.mjs';
import { lockedWrite, project, readCheckpointFile, stage } from './replay.mjs';

const pack = value => Buffer.from(JSON.stringify(value));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const interval = (lo, hi = lo) => ({ lo, hi });
const range = (start, end) => ({ start, end });
const start = '2026-11-26T20:50:47Z';
const end = '2026-12-01T20:50:47Z';
const close = '2026-12-01T20:50:46.999Z';
const acquisition0 = '2026-11-29T00:00:00Z';
const acquisition1 = '2026-11-30T00:00:00Z';
const acquisition2 = '2026-12-10T00:00:00Z';
const acquisition3 = '2026-12-11T00:00:00Z';
const span = [range(acquisition0, acquisition1), range(acquisition1, acquisition2), range(acquisition2, acquisition3)];
const lane = 'synthetic-public-metadata-contract';
const segment = { id: 'synthetic-intake-test', realm: 'public-observation', window: range(start, end),
  baseline: 'missing', coverage: 'partial', sourcePins: [] };
const envelope = events => ({ segment, events });
const observation = (id, when, observedAt) => ({ id, subject: 'synthetic:historical-lane', realm: 'public-observation',
  kind: 'source-observation', eventTime: interval(when), availableTime: interval(observedAt), observedAt,
  evidence: [{ source: 'fixture', digest: null }], data: {} });
const first = observation('first', acquisition0, acquisition0);
const laterFound = observation('later-found', start, acquisition2);
const open = stage(envelope([]));
const afterFirst = stage(envelope([first]));
const afterLast = stage(envelope([first, laterFound]));
const page = (cursor, rows) => ({ profile: 'lts.historical-source-page/1', lane, cursor,
  observationRange: span[cursor], envelope: envelope(rows) });
const firstPage = pack(page(0, [first]));
const lastPage = pack(page(2, [laterFound]));
const plan = {
  profile: 'lts.historical-source-plan/1', lane, segment: segment.id, initialHead: open.sha256,
  observationRange: range(acquisition0, acquisition3),
  steps: [
    { cursor: 0, observationRange: span[0], before: open.sha256, after: afterFirst.sha256, pageSha256: hash(firstPage) },
    { cursor: 1, observationRange: span[1], before: afterFirst.sha256, after: afterFirst.sha256, pageSha256: null, gap: 'unavailable' },
    { cursor: 2, observationRange: span[2], before: afterFirst.sha256, after: afterLast.sha256, pageSha256: hash(lastPage) },
  ],
};
const digest = hash(pack(plan));
const selected = mode => ({ asOf: close, mode, observedBy: acquisition3 });

await test('approved pages advance from their exact predecessor with retry and explicit missing ranges', () => {
  const intake = openHistoricalIngest(pack(plan), digest);
  assert.deepEqual(historicalIntakeCoverage(intake, open).ranges.map(row => row.status), ['pending', 'unavailable', 'pending']);
  assert.throws(() => appendHistoricalPage(intake, open, 2, lastPage), /predecessor changed/);
  const accepted = appendHistoricalPage(intake, open, 0, firstPage);
  assert.deepEqual(accepted, { checkpoint: afterFirst, retry: false });
  assert.deepEqual(appendHistoricalPage(intake, accepted.checkpoint, 0, firstPage), { checkpoint: afterFirst, retry: true });
  assert.throws(() => appendHistoricalPage(intake, afterFirst, 1, lastPage), /outside/);
  const reentered = openHistoricalIngest(pack(plan), digest);
  const final = appendHistoricalPage(reentered, JSON.parse(JSON.stringify(accepted.checkpoint)), 2, lastPage);
  assert.deepEqual(final.checkpoint, afterLast);
  const coverage = historicalIntakeCoverage(intake, final.checkpoint);
  assert.deepEqual(coverage.ranges.map(row => row.status), ['received', 'unavailable', 'received']);
  assert.equal(coverage.authoritativeSourcePopulation, 'unverified');
  assert.deepEqual(project(final.checkpoint.envelope, selected('as-known')).events.map(row => row.id), ['first']);
  assert.deepEqual(project(final.checkpoint.envelope, selected('retrospective')).events.map(row => row.id), ['later-found', 'first']);
});

await test('integrity and range fences reject incompatible plan metadata and page contents', () => {
  assert.throws(() => openHistoricalIngest(pack(plan), '0'.repeat(64)), /approved digest/);
  const intake = openHistoricalIngest(pack(plan), digest);
  assert.throws(() => appendHistoricalPage({ ...intake }, open, 0, firstPage), /no pinned source plan/);
  assert.throws(() => appendHistoricalPage(intake, open, 0, Buffer.concat([firstPage, Buffer.from(' ')])), /approved digest/);
  const fork = stage(envelope([laterFound]));
  assert.throws(() => historicalIntakeCoverage(intake, fork), /Unknown/);
  assert.throws(() => appendHistoricalPage(intake, { ...afterFirst, envelope: fork.envelope }, 0, firstPage), /digest mismatch/);
  const outOfRange = pack(page(2, [{ ...laterFound, observedAt: acquisition3 }]));
  const extended = { ...plan, steps: plan.steps.map((step, index) => index === 2 ?
    { ...step, pageSha256: hash(outOfRange) } : step) };
  const corrupted = openHistoricalIngest(pack(extended), hash(pack(extended)));
  assert.throws(() => appendHistoricalPage(corrupted, afterFirst, 2, outOfRange), /outside the public observation range/);
});

await test('file ingestion uses the existing lock and preserves the prior checkpoint on failure', () => {
  const folder = mkdtempSync(join(tmpdir(), 'lts-historical-ingest-'));
  try {
    const path = join(folder, 'checkpoint.json');
    const intake = openHistoricalIngest(pack(plan), digest);
    lockedWrite(path, () => open);
    assert.throws(() => commitHistoricalPage(intake, path, 2, lastPage), /predecessor changed/);
    assert.deepEqual(readCheckpointFile(path), open);
    writeFileSync(`${path}.lock`, 'active writer');
    assert.throws(() => commitHistoricalPage(intake, path, 0, firstPage), { code: 'EEXIST' });
    unlinkSync(`${path}.lock`);
    assert.deepEqual(commitHistoricalPage(intake, path, 0, firstPage), { sha256: afterFirst.sha256, retry: false });
    assert.deepEqual(commitHistoricalPage(intake, path, 0, firstPage), { sha256: afterFirst.sha256, retry: true });
    const bytes = readFileSync(path);
    assert.throws(() => lockedWrite(path, () => ({ large: '1'.repeat(16 * 1024 * 1024) })), /bounded replay checkpoint/);
    assert.deepEqual(readFileSync(path), bytes);
    assert.deepEqual(commitHistoricalPage(intake, path, 2, lastPage), { sha256: afterLast.sha256, retry: false });
    assert.deepEqual(readCheckpointFile(path), afterLast);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
