import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspectHistoricalRecovery, recoverHistoricalCheckpoint } from './recover.mjs';
import { lockedWrite, stage } from './replay.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const pack = plan => Buffer.from(JSON.stringify(plan));
const checkpoint = stage({
  segment: { id: 'recovery-controlled-test', realm: 'public-observation', baseline: 'missing', coverage: 'partial', sourcePins: [],
    window: { start: '2026-11-26T20:50:47Z', end: '2026-12-01T20:50:47Z' } },
  events: [],
});
const childCode = `
  import { writeFileSync } from 'node:fs';
  import { lockedWrite } from ${JSON.stringify(new URL('./replay.mjs', import.meta.url).href)};
  const target = process.argv[1];
  lockedWrite(target, () => {
    writeFileSync(target + '.tmp-' + process.pid, 'uncommitted successor', { flag: 'wx' });
    process.stdout.write('holding lock');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
  });
`;

await test('a killed writer can be recovered to a new generation after independent exact fencing', { timeout: 5000 }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'lts-historical-recover-'));
  const source = join(folder, 'active.json');
  const destination = join(folder, 'replacement');
  let child;
  try {
    lockedWrite(source, () => checkpoint);
    const committed = readFileSync(source);
    child = spawn(process.execPath, ['--input-type=module', '-e', childCode, source], { stdio: ['ignore', 'pipe', 'inherit'] });
    const exited = once(child, 'exit');
    const ready = await Promise.race([once(child.stdout, 'data'), exited]);
    assert.equal(String(ready[0]), 'holding lock');
    const pending = `${source}.tmp-${child.pid}`;
    const retainedPending = readFileSync(pending);
    const retainedLock = readFileSync(`${source}.lock`);
    const approval = { profile: 'lts.historical-recovery/1', destination, snapshot: inspectHistoricalRecovery(source),
      quiescence: { reviewer: 'isolated test reviewer', state: 'verified-fenced', evidenceSha256: hash('synthetic fence proof') } };
    const exact = pack(approval);
    assert.throws(() => recoverHistoricalCheckpoint(exact, hash(exact)), /writer is still active/);
    assert.equal(existsSync(destination), false);
    child.kill('SIGKILL');
    assert.deepEqual(await exited, [null, 'SIGKILL']);
    assert.throws(() => lockedWrite(source, () => checkpoint), { code: 'EEXIST' });
    assert.deepEqual(readFileSync(source), committed);

    const unfenced = pack({ ...approval, quiescence: { ...approval.quiescence, state: 'unverified' } });
    assert.throws(() => recoverHistoricalCheckpoint(unfenced, hash(unfenced)), /reviewed writer fence/);
    assert.throws(() => recoverHistoricalCheckpoint(exact, '0'.repeat(64)), /approval digest mismatch/);
    writeFileSync(pending, 'changed pending bytes');
    assert.throws(() => recoverHistoricalCheckpoint(exact, hash(exact)), /differ from the approved snapshot/);
    writeFileSync(pending, retainedPending);
    writeFileSync(source, Buffer.concat([committed, Buffer.from(' ')]));
    assert.throws(() => recoverHistoricalCheckpoint(exact, hash(exact)), /differ from the approved snapshot/);
    writeFileSync(source, committed);
    assert.equal(existsSync(destination), false);

    const recovered = recoverHistoricalCheckpoint(exact, hash(exact));
    assert.equal(recovered.checkpointSha256, checkpoint.sha256);
    assert.deepEqual(readFileSync(recovered.output), committed);
    assert.deepEqual(readFileSync(source), committed);
    assert.deepEqual(readFileSync(`${source}.lock`), retainedLock);
    assert.deepEqual(readFileSync(pending), retainedPending);
    assert.throws(() => recoverHistoricalCheckpoint(exact, hash(exact)), { code: 'EEXIST' });
    assert.equal(lockedWrite(recovered.output, () => checkpoint), checkpoint.sha256);
  } finally {
    if (child?.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    rmSync(folder, { recursive: true, force: true });
  }
});

await test('an old ownerless lock cannot authorize recovery', () => {
  const folder = mkdtempSync(join(tmpdir(), 'lts-historical-legacy-lock-'));
  try {
    const source = join(folder, 'active.json');
    lockedWrite(source, () => checkpoint);
    writeFileSync(`${source}.lock`, '');
    const destination = join(folder, 'replacement');
    const approval = pack({ profile: 'lts.historical-recovery/1', destination, snapshot: inspectHistoricalRecovery(source),
      quiescence: { reviewer: 'isolated test reviewer', state: 'verified-fenced', evidenceSha256: hash('synthetic fence proof') } });
    assert.throws(() => recoverHistoricalCheckpoint(approval, hash(approval)), /Unverifiable historical writer lock owner/);
    assert.equal(existsSync(destination), false);
    assert.equal(readFileSync(`${source}.lock`).length, 0);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
