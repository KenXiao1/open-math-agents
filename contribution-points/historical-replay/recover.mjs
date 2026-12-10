import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, fsyncSync, mkdirSync, openSync, readSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verifyCheckpoint } from './replay.mjs';

const checkpointCap = 16 * 1024 * 1024;
const approvalCap = 64 * 1024;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const parse = bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));

function insist(condition, message) {
  if (!condition) throw new Error(message);
}

function readRegular(path, cap) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    insist(stat.isFile() && stat.size <= cap, 'Invalid or oversized recovery artifact');
    const data = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < data.length) {
      const count = readSync(fd, data, offset, data.length - offset, null);
      if (!count) break;
      offset += count;
    }
    insist(offset === stat.size, 'Recovery artifact changed during read');
    return data.subarray(0, offset);
  } finally {
    closeSync(fd);
  }
}

function snapshot(source) {
  const bytes = readRegular(source, checkpointCap);
  const checkpoint = verifyCheckpoint(parse(bytes));
  const lock = readRegular(`${source}.lock`, approvalCap);
  const directory = dirname(source);
  const prefix = `${basename(source)}.tmp-`;
  const pendingNames = readdirSync(directory).filter(name => name.startsWith(prefix)).sort();
  insist(pendingNames.length <= 64, 'Too many recovery artifacts');
  const pending = pendingNames.map(name => ({ name, sha256: hash(readRegular(join(directory, name), checkpointCap)) }));
  return { bytes, lock, pins: { source, checkpointSha256: checkpoint.sha256, fileSha256: hash(bytes), lockSha256: hash(lock), pending } };
}

export function inspectHistoricalRecovery(source) {
  return snapshot(resolve(source)).pins;
}

function requireInactiveWriter(lock) {
  let owner;
  try { owner = parse(lock); } catch { throw new Error('Unverifiable historical writer lock owner'); }
  insist(owner?.profile === 'lts.historical-writer-lock/1' && owner.host === hostname() &&
    Number.isSafeInteger(owner.pid) && owner.pid > 0, 'Unverifiable historical writer lock owner');
  try {
    process.kill(owner.pid, 0);
  } catch (error) {
    if (error.code === 'ESRCH') return;
    throw new Error('Unable to verify historical writer inactivity', { cause: error });
  }
  throw new Error('Historical writer is still active');
}

function syncDirectory(path) {
  const fd = openSync(path, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

// The approved hash comes from the separate offline operator/reviewer. The PID
// check is an additional veto and never authorizes recovery by itself.
export function recoverHistoricalCheckpoint(approvalBytes, approvedSha256) {
  insist(approvalBytes instanceof Uint8Array && approvalBytes.length <= approvalCap, 'Invalid historical recovery approval');
  const approved = Buffer.from(approvalBytes);
  insist(digest(approvedSha256) && hash(approved) === approvedSha256, 'Historical recovery approval digest mismatch');
  const plan = parse(approved);
  insist(plan?.profile === 'lts.historical-recovery/1' && plan.quiescence?.state === 'verified-fenced' &&
    digest(plan.quiescence.evidenceSha256) && typeof plan.quiescence.reviewer === 'string' && plan.quiescence.reviewer.trim() &&
    typeof plan.snapshot?.source === 'string' && typeof plan.destination === 'string' &&
    resolve(plan.snapshot.source) === plan.snapshot.source && resolve(plan.destination) === plan.destination,
    'Historical recovery needs a separately reviewed writer fence and exact paths');

  const first = snapshot(plan.snapshot.source);
  requireInactiveWriter(first.lock);
  const expected = plan.snapshot;
  const matches = current => current.pins.checkpointSha256 === expected.checkpointSha256 &&
    current.pins.fileSha256 === expected.fileSha256 && current.pins.lockSha256 === expected.lockSha256 &&
    Array.isArray(expected.pending) && current.pins.pending.length === expected.pending.length &&
    current.pins.pending.every((file, index) => file.name === expected.pending[index]?.name && file.sha256 === expected.pending[index]?.sha256);
  insist(matches(first), 'Committed or pending historical recovery artifacts differ from the approved snapshot');
  const ready = snapshot(expected.source);
  insist(matches(ready), 'Historical recovery artifacts changed after review');
  requireInactiveWriter(ready.lock);

  // Use a fresh directory, so recovery cannot replace a live output or adopt an
  // old pending write. Source, lock and pending artifacts stay where they were.
  mkdirSync(plan.destination, { mode: 0o700 });
  const output = join(plan.destination, 'checkpoint.json');
  const pending = join(plan.destination, 'checkpoint.recovering');
  const fd = openSync(pending, 'wx', 0o600);
  try { writeFileSync(fd, ready.bytes); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(pending, output);
  syncDirectory(plan.destination);
  syncDirectory(dirname(plan.destination));
  return { output, checkpointSha256: ready.pins.checkpointSha256, fileSha256: ready.pins.fileSha256, approvalSha256: approvedSha256 };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [command, file, pin] = process.argv.slice(2);
  try {
    if (command === 'inspect' && file && !pin) console.log(JSON.stringify(inspectHistoricalRecovery(file), null, 2));
    else if (command === 'recover' && file && pin) console.log(JSON.stringify(recoverHistoricalCheckpoint(readRegular(file, approvalCap), pin), null, 2));
    else throw new Error('usage: inspect SOURCE | recover APPROVAL APPROVED_SHA256');
  } catch (error) {
    console.error(`HOLD: ${error.message}`);
    process.exitCode = 2;
  }
}
